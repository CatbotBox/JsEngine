import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {GamepadButton, Key} from "../../../src/engine/input";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveData, SaveDocument} from "../../../src/engine/saveData";
import {formatHudText, UiInteractable} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {centerOf, menuButtonOf, movePointer, pressPointer, releasePointer} from "../../support/tanks/menuPointer";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TanksPhase, TanksRunOptions} from "../../../demo/tanks/generated/config";
import type {TanksConfig, TanksState} from "../../../demo/tanks/generated/config";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {resetTanksProgress} from "../../../demo/tanks/scripts/progress/progressLoading";
import {starTotalOn, stageStarsOn} from "../../../demo/tanks/scripts/progress/campaignProgress";
import {NO_STARS, STARS_PER_STAGE, stageStarsTextOf} from "../../../demo/tanks/scripts/progress/stageStars";
import type {StageStars} from "../../../demo/tanks/scripts/progress/stageStars";
import {highScoreTableOf} from "../../../demo/tanks/scripts/progress/highScores";
import {TanksProgress} from "../../../demo/tanks/scripts/progress/progress";
import {CAMPAIGN_DOCUMENT, RUN_OPTIONS_DOCUMENT, TIPS_DOCUMENT, UNLOCKS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";

const FRAMES_PER_SECOND = 60;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const TITLE_FRAMES = 30;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const STAGE_CLEAR_FRAMES = 6 * FRAMES_PER_SECOND;
const RESPAWN_FRAMES = 4 * FRAMES_PER_SECOND;
const PHASE_CHANGE_FRAMES = 10;
const MAX_MENU_PRESSES = 9;
const FIRST_STAGE_NUMBER = 1;
const NO_POINTS = 0;
const KILLS_TO_LOSE = 99;
const REACHED_ON_NORMAL = 5;
const REACHED_ON_HARD = 2;
const OUT_OF_RANGE_STAGES = 99;
const NORMAL = "NORMAL";
const HARD = "HARD";
const MENU_MOVE_SOUND = "menuMove.wav";
const MS_PER_SECOND = 1000;
const RETRY_LABEL = "RETRY";

type SavedDocument = readonly [Pick<SaveDocument<unknown>, "key" | "version">, unknown];

const TIPS_SEEN: SavedDocument = [TIPS_DOCUMENT, {seen: true}];
const HARD_UNLOCKED: SavedDocument = [UNLOCKS_DOCUMENT, {difficulties: [HARD]}];
const TWO_CAMPAIGNS: SavedDocument = [CAMPAIGN_DOCUMENT, {[NORMAL]: {reachedStages: REACHED_ON_NORMAL}, [HARD]: {reachedStages: REACHED_ON_HARD}}];

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const warnings: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
recorder.warn = (...data: unknown[]) => warnings.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(recorder);

function storeWith(...documents: readonly SavedDocument[]): MemorySaveDataStore {
    return new MemorySaveDataStore(documents.map(([document, data]) => [document.key, saveDocumentText(document.version, data)]));
}

class CampaignGame {
    public readonly sounds = new TankSoundLog();

    public constructor(public readonly world: DebugWorld, public readonly driver: TanksDriver, public readonly saveData: SaveData) {
        this.sounds.install(world);
    }

    public get config(): TanksConfig {
        return this.driver.config;
    }

    public get state(): TanksState {
        return this.driver.state;
    }

    public get progress(): TanksProgress {
        return this.world.resources.get(TanksProgress);
    }

    public text(): string {
        return this.driver.screenText();
    }

    public async tap(key: Key): Promise<void> {
        this.driver.tap(key);
        await this.driver.step(SETTLE_FRAMES);
    }

    public async focus(action: TanksMenuAction): Promise<boolean> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.driver.focusedAction() !== action; press++) await this.tap(Key.Down);
        return this.driver.focusedAction() === action;
    }

    public stageRow(stageNumber: number, stars: StageStars = NO_STARS): string {
        const stages = this.config.stages, arena = this.config.arenas[stages[stageNumber - FIRST_STAGE_NUMBER].arena];
        return formatHudText(this.config.hud.title.stageFormat, {stage: stageNumber, stages: stages.length, arena: arena.name, stars: stageStarsTextOf(this.config.hud.stars, stars)});
    }

    public stageRowDisabled(): boolean {
        return this.world.entityManager.getComponent<UiInteractable>(menuButtonOf(this.world, TanksMenuAction.Stage), UiInteractable)?.disabled === true;
    }

    public async playing(stageNumber: number): Promise<boolean> {
        const started = await this.driver.runUntil(() => this.state.phase === TanksPhase.Playing && this.state.stage === stageNumber - FIRST_STAGE_NUMBER && this.driver.ownTank() !== undefined, STAGE_CLEAR_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        return started;
    }

    public async play(stageNumber: number): Promise<boolean> {
        return await this.focus(TanksMenuAction.Play) && await this.confirmed(stageNumber);
    }

    public async confirmed(stageNumber: number): Promise<boolean> {
        this.driver.tap(Key.Enter);
        await this.driver.step();
        return this.playing(stageNumber);
    }

    public async die(): Promise<void> {
        await this.driver.runUntil(() => this.driver.ownTank()?.alive === true, RESPAWN_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        this.driver.destroyOwnTank();
        await this.driver.step(SETTLE_FRAMES);
    }

    public async lose(): Promise<boolean> {
        this.driver.setBotKills(KILLS_TO_LOSE);
        const over = await this.driver.runUntil(() => this.state.phase === TanksPhase.GameOver && this.driver.menuShows(TanksMenuAction.Retry), PHASE_CHANGE_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        return over;
    }

    public async clearInto(phase: TanksPhase): Promise<boolean> {
        this.driver.setPlayerKills(this.config.stages[this.state.stage].killsToWin);
        const reached = await this.driver.runUntil(() => this.state.phase === phase, STAGE_CLEAR_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        return reached;
    }

    public async toTitle(): Promise<boolean> {
        await this.tap(Key.Escape);
        await this.tap(Key.Escape);
        const back = await this.driver.runUntil(() => this.state.phase === TanksPhase.Title && this.driver.activeScene() === TITLE_SCENE_FILE && this.driver.ownTank() === undefined, MAX_SCENE_FRAMES);
        await this.driver.step(TITLE_FRAMES);
        return back;
    }

    public async stop(): Promise<void> {
        await this.saveData.flush();
        this.world.stop();
    }
}

async function startGame(store: MemorySaveDataStore): Promise<CampaignGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    const saveData = await insertSaveData(world, store);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const game = new CampaignGame(world, new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)), saveData);
    await game.driver.step(TITLE_FRAMES);
    return game;
}

async function checkFreshSave(): Promise<void> {
    log("--- a fresh save has no stage to choose; a stage counts as reached when it begins");
    const store = storeWith(TIPS_SEEN), game = await startGame(store);
    const text = game.config.hud.title, arena = game.config.arenas[game.config.stages[0].arena].name;
    expect(game.stageRowDisabled() && game.text().includes(formatHudText(text.onlyStageFormat, {stage: FIRST_STAGE_NUMBER, stages: game.config.stages.length, arena, stars: stageStarsTextOf(game.config.hud.stars, NO_STARS)})),
        "the STAGE row shows stage 1 and is disabled");
    await game.focus(TanksMenuAction.Difficulty);
    await game.tap(Key.Down);
    expect(game.driver.focusedAction() === TanksMenuAction.Records, "Down skips the disabled row");
    expect(await game.play(1) && game.progress.campaign.get(NORMAL)?.reachedStages === 1, "PLAY starts stage 1");
    expect(await game.clearInto(TanksPhase.StageClear) && game.progress.campaign.get(NORMAL)?.reachedStages === 1, "clearing stage 1 does not count stage 2 yet");
    expect(await game.playing(2) && game.progress.campaign.get(NORMAL)?.reachedStages === 2, "stage 2 counts once it begins");
    await game.stop();
    const again = await startGame(store);
    expect(!again.stageRowDisabled() && again.text().includes(again.stageRow(2)), `after a restart the title shows "${again.stageRow(2)}"`);
    expect(await again.play(2) && again.state.score === NO_POINTS && again.state.kills === NO_POINTS, "PLAY continues at stage 2 with no score and no kills");
    await again.stop();
}

async function checkChoosing(): Promise<void> {
    log("--- the STAGE row steps over the reached stages with the keys, the pad and the mouse");
    const game = await startGame(storeWith(TIPS_SEEN, HARD_UNLOCKED, TWO_CAMPAIGNS)), driver = game.driver, world = game.world;
    expect(game.text().includes(game.stageRow(REACHED_ON_NORMAL)), `the row defaults to the furthest stage, "${game.stageRow(REACHED_ON_NORMAL)}"`);
    expect(await game.focus(TanksMenuAction.Stage), "Down reaches the row");
    const ticks = game.sounds.playsOf(MENU_MOVE_SOUND).length;
    await game.tap(Key.Right);
    expect(game.text().includes(game.stageRow(1)) && game.sounds.playsOf(MENU_MOVE_SOUND).length === ticks + 1, "Right wraps to stage 1 with one move sound");
    await game.tap(Key.Left);
    await game.tap(Key.Left);
    expect(game.text().includes(game.stageRow(REACHED_ON_NORMAL - 1)), "Left twice steps back to the stage before the furthest");
    await game.tap(Key.Enter);
    expect(game.text().includes(game.stageRow(REACHED_ON_NORMAL)), "Enter steps forward");
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadLeft);
    await driver.step(SETTLE_FRAMES);
    expect(game.text().includes(game.stageRow(REACHED_ON_NORMAL - 1)), "d-pad Left steps back");
    await game.focus(TanksMenuAction.Play);
    const row = centerOf(world, menuButtonOf(world, TanksMenuAction.Stage));
    movePointer(world, row);
    await driver.step(SETTLE_FRAMES);
    const hovered = driver.focusedAction() === TanksMenuAction.Stage;
    pressPointer(world, row);
    await driver.step();
    releasePointer(world, row);
    await driver.step(SETTLE_FRAMES);
    expect(hovered && game.text().includes(game.stageRow(REACHED_ON_NORMAL)), "the mouse focuses the row and a click steps forward");
    await game.stop();
}

async function checkDifficultyAndMode(): Promise<void> {
    log("--- the chosen stage follows the difficulty and the mode");
    const game = await startGame(storeWith(TIPS_SEEN, HARD_UNLOCKED, TWO_CAMPAIGNS)), chosen = 3;
    await game.focus(TanksMenuAction.Stage);
    for (let step = REACHED_ON_NORMAL; step > chosen; step--) await game.tap(Key.Left);
    await game.focus(TanksMenuAction.Difficulty);
    await game.tap(Key.Right);
    expect(game.text().includes(game.stageRow(REACHED_ON_HARD)), `HARD clamps stage ${chosen} to its furthest, "${game.stageRow(REACHED_ON_HARD)}"`);
    await game.tap(Key.Right);
    expect(game.stageRowDisabled(), "the locked VETERAN has no stage to choose");
    await game.tap(Key.Left);
    await game.tap(Key.Left);
    expect(game.text().includes(game.stageRow(chosen)), `NORMAL shows stage ${chosen} again`);
    await game.focus(TanksMenuAction.Mode);
    await game.tap(Key.Right);
    expect(game.stageRowDisabled() && game.text().includes(game.config.survival.hud.stageRowText), `SURVIVAL disables the row and shows "${game.config.survival.hud.stageRowText}"`);
    await game.tap(Key.Right);
    expect(await game.play(chosen), `PLAY starts the chosen stage ${chosen}`);
    expect(await game.lose() && await game.toTitle() && game.text().includes(game.stageRow(REACHED_ON_NORMAL)), "back on the title the row is on the furthest stage again");
    await game.stop();
}

async function checkRetry(): Promise<void> {
    log("--- RETRY restarts the lost stage in the campaign, and starts over after victory and in survival");
    const last = 8, game = await startGame(storeWith(TIPS_SEEN, [CAMPAIGN_DOCUMENT, {[NORMAL]: {reachedStages: last}}])), {driver, state} = game;
    const retryStage = game.config.hud.retryStageButton;
    await game.focus(TanksMenuAction.Stage);
    for (let stage = last; stage > REACHED_ON_NORMAL; stage--) await game.tap(Key.Left);
    expect(await game.play(REACHED_ON_NORMAL), `a run starts at stage ${REACHED_ON_NORMAL}`);
    driver.setPlayerKills(3);
    await driver.step(SETTLE_FRAMES);
    const score = state.score;
    expect(score > NO_POINTS && await game.lose() && game.text().includes(retryStage), `GAME OVER offers "${retryStage}"`);
    const entry = highScoreTableOf(game.progress.highScores, NORMAL)[0];
    expect(entry?.score === score && entry.stage === REACHED_ON_NORMAL, "the run enters the high scores with what it earned");
    expect(await game.confirmed(REACHED_ON_NORMAL) && state.score === NO_POINTS && state.kills === NO_POINTS, "it restarts the stage with no score and no kills");
    expect(await game.lose() && await game.toTitle() && await game.play(last), "PLAY starts the last stage");
    expect(await game.clearInto(TanksPhase.Victory) && game.progress.unlocks.difficulties.has(HARD), "clearing it alone wins and unlocks HARD");
    expect(!game.text().includes(retryStage) && game.text().includes(RETRY_LABEL) && await game.confirmed(1), "RETRY after VICTORY starts over at stage 1");
    await game.lose();
    await game.toTitle();
    await game.focus(TanksMenuAction.Mode);
    await game.tap(Key.Right);
    expect(await game.play(1) && state.survival, "a survival run starts");
    state.lives = 0;
    const over = await driver.runUntil(() => state.phase === TanksPhase.GameOver && driver.menuShows(TanksMenuAction.Retry), PHASE_CHANGE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    expect(over && !game.text().includes(retryStage) && game.text().includes(RETRY_LABEL) && await game.confirmed(1) && state.survival && state.wave === 0, "RETRY in survival starts over at wave 1");
    await game.stop();
}

async function checkStars(): Promise<void> {
    log("--- clearing a stage earns up to three stars, and the best of each is kept");
    const store = storeWith(TIPS_SEEN), game = await startGame(store), {driver, state} = game, stage = game.config.stages[0], overParMs = (stage.parSeconds + 1) * MS_PER_SECOND;
    const starsOn = (index: number): StageStars => stageStarsOn(game.progress.campaign, NORMAL, index);
    expect(game.text().includes(`stars 0/${game.config.stages.length * STARS_PER_STAGE}`), "a fresh title shows no stars");
    await game.play(1);
    for (let death = 0; death <= stage.starDeaths; death++) await game.die();
    expect(state.stageDeaths === stage.starDeaths + 1, `the stage counts ${state.stageDeaths} deaths`);
    await game.tap(Key.Escape);
    await game.focus(TanksMenuAction.RestartStage);
    expect(await game.confirmed(1) && state.stageDeaths === 0, "RESTART STAGE counts from zero again");
    for (let death = 0; death <= stage.starDeaths; death++) await game.die();
    expect(await game.clearInto(TanksPhase.StageClear) && JSON.stringify(starsOn(0)) === JSON.stringify({cleared: true, underPar: true, fewDeaths: false}), "a quick clear with too many deaths earns two stars");
    const {earned, missed} = game.config.hud.stars;
    expect([`${earned} STAGE 1 CLEAR`, `${earned} time `, `par ${stage.parSeconds} s`, `${missed} lives lost ${stage.starDeaths + 1}, max ${stage.starDeaths}`].every(text => game.text().includes(text)),
        "the banner shows what each star was for, the time against par and the lives lost against the limit");
    expect(await game.playing(2) && state.stageDeaths === 0, "the next stage counts its own deaths");
    await game.lose();
    await game.toTitle();
    await game.focus(TanksMenuAction.Stage);
    await game.tap(Key.Left);
    expect(game.text().includes(game.stageRow(1, starsOn(0))) && game.text().includes("stars 2/"), `the title shows "${game.stageRow(1, starsOn(0))}" and the total`);
    await game.play(1);
    state.stageTimeMs = overParMs;
    expect(await game.clearInto(TanksPhase.StageClear) && game.text().includes(`${missed} time `) && game.text().includes(`${earned} lives lost 0`) && starTotalOn(game.progress.campaign, NORMAL, 1) === STARS_PER_STAGE,
        "a slow clear without deaths adds the third star and keeps the time star");
    expect(starTotalOn(game.progress.campaign, HARD, 1) === 0, "HARD has no stars from it");
    await game.stop();
    const again = await startGame(store);
    expect(again.text().includes(`stars ${STARS_PER_STAGE}/`), "the stars are saved");
    resetTanksProgress(again.world);
    await again.driver.step(SETTLE_FRAMES);
    expect(again.text().includes("stars 0/"), "a progress reset erases them");
    await again.focus(TanksMenuAction.Mode);
    await again.tap(Key.Right);
    expect(!again.text().includes("stars "), "SURVIVAL shows no stars");
    await again.stop();
}

async function checkSavedData(): Promise<void> {
    log("--- damaged, out-of-range and reset campaign progress");
    const damaged = await startGame(storeWith(TIPS_SEEN, [CAMPAIGN_DOCUMENT, {[NORMAL]: {reachedStages: "5"}}]));
    expect(damaged.stageRowDisabled() && warnings.some(text => text.includes(`"${CAMPAIGN_DOCUMENT.key}"`) && text.includes("unreadable")), "damaged data warns and leaves only stage 1");
    await damaged.stop();
    const store = storeWith(TIPS_SEEN, HARD_UNLOCKED, [RUN_OPTIONS_DOCUMENT, {difficulty: HARD}], [CAMPAIGN_DOCUMENT, {[HARD]: {reachedStages: OUT_OF_RANGE_STAGES}}]), game = await startGame(store), stages = game.config.stages.length;
    expect(game.text().includes(game.stageRow(stages)), `${OUT_OF_RANGE_STAGES} reached stages count as ${stages}`);
    resetTanksProgress(game.world);
    await game.driver.step(SETTLE_FRAMES);
    await game.saveData.flush();
    expect(game.stageRowDisabled() && !store.texts.has(CAMPAIGN_DOCUMENT.key) && game.config.difficulties[game.world.resources.get(TanksRunOptions).difficulty].name === NORMAL,
        "a progress reset erases it and goes back to stage 1 on NORMAL");
    await game.stop();
}

async function main(): Promise<void> {
    await checkFreshSave();
    await checkChoosing();
    await checkDifficultyAndMode();
    await checkRetry();
    await checkStars();
    await checkSavedData();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks campaign progress integration failures`);
        process.exit(1);
    }
    log("tanks campaign progress integration test OK");
    process.exit(0);
}

void main();
