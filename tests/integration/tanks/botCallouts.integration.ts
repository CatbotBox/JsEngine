import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveData, SaveDocument} from "../../../src/engine/saveData";
import {formatHudText} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TanksPhase} from "../../../demo/tanks/generated/config";
import {resetTanksProgress} from "../../../demo/tanks/scripts/progress/progressLoading";
import {CAMPAIGN_DOCUMENT, SEEN_BOT_STYLES_DOCUMENT, TIPS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";

const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const TITLE_FRAMES = 30;
const ATTRACT_FRAMES = 5 * FRAMES_PER_SECOND;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const PAUSE_FRAMES = 5 * FRAMES_PER_SECOND;
const MAX_MENU_PRESSES = 9;
const CALLOUT_ROW = 2;
const RUSHER = 0;
const FLANKER = 1;
const SNIPER = 2;
const HEAVY = 3;
const HEAVY_STAGE = 7;
const NO_KILLS = 0;
const NORMAL = "NORMAL";
const ALL_STYLES = ["rusher", "flanker", "sniper", "heavy"];

type SavedDocument = readonly [Pick<SaveDocument<unknown>, "key" | "version">, unknown];

const TIPS_SEEN: SavedDocument = [TIPS_DOCUMENT, {seen: true}];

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

class CalloutGame {
    public constructor(public readonly world: DebugWorld, public readonly driver: TanksDriver, public readonly saveData: SaveData) {
    }

    public calloutOf(style: number): string {
        const {bot, tankKinds} = this.driver.config, {callout, kind} = bot.styles[style];
        return formatHudText(callout, {hits: tankKinds[kind].hitPoints});
    }

    public showsText(text: string): boolean {
        return this.driver.screenRow(CALLOUT_ROW).includes(text);
    }

    public shownStyles(): number[] {
        return this.driver.config.bot.styles.map((_, index) => index).filter(index => this.driver.screenText().includes(this.calloutOf(index)));
    }

    public async focus(action: TanksMenuAction): Promise<void> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.driver.focusedAction() !== action; press++) await this.tap(Key.Down);
    }

    public async tap(key: Key): Promise<void> {
        this.driver.tap(key);
        await this.driver.step(SETTLE_FRAMES);
    }

    public async play(): Promise<void> {
        await this.focus(TanksMenuAction.Play);
        this.driver.tap(Key.Enter);
        await this.driver.runUntil(() => this.driver.state.phase === TanksPhase.Playing && this.driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    }

    public async shows(style: number): Promise<boolean> {
        const {stageIntroMs} = this.driver.config.flow, waitFrames = Math.ceil((stageIntroMs + this.driver.config.hud.botCalloutMs) / FRAME_MS) + SETTLE_FRAMES;
        return this.driver.runUntil(() => this.showsText(this.calloutOf(style)), waitFrames);
    }

    public async runCallout(): Promise<void> {
        await this.driver.step(Math.ceil(this.driver.config.hud.botCalloutMs / FRAME_MS) + SETTLE_FRAMES);
    }

    public async stop(): Promise<void> {
        await this.saveData.flush();
        this.world.stop();
    }
}

async function startGame(store: MemorySaveDataStore): Promise<CalloutGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    const saveData = await insertSaveData(world, store);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const game = new CalloutGame(world, new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)), saveData);
    await game.driver.step(TITLE_FRAMES);
    return game;
}

async function checkFirstStage(): Promise<void> {
    log("--- stage 1 introduces its three types one by one, once");
    const store = storeWith(TIPS_SEEN), game = await startGame(store), {driver} = game, {state, config} = driver;
    await driver.step(ATTRACT_FRAMES);
    expect(game.shownStyles().length === 0, "the attract battle introduces nothing");
    await game.play();
    let duringIntro = 0;
    while (state.phaseTimeMs < config.flow.stageIntroMs - FRAME_MS) {
        await driver.step();
        duringIntro += game.shownStyles().length;
    }
    expect(duringIntro === 0, "nothing shows during the stage intro");
    expect(await game.shows(RUSHER) && game.shownStyles().length === 1, `then "${game.calloutOf(RUSHER)}" shows alone`);
    await game.tap(Key.Escape);
    await driver.step(PAUSE_FRAMES);
    await game.tap(Key.Escape);
    expect(game.showsText(game.calloutOf(RUSHER)), "a pause does not use up its time");
    expect(await game.shows(FLANKER) && game.shownStyles().length === 1, `then "${game.calloutOf(FLANKER)}"`);
    driver.setBotKills(config.stages[state.stage].botKillsToWin - 1);
    await driver.step(SETTLE_FRAMES);
    expect(game.showsText(config.hud.lastLifeText) && game.shownStyles().length === 0, "LAST LIFE replaces it at once");
    driver.setBotKills(NO_KILLS);
    expect(await game.shows(FLANKER), "and it starts again afterwards");
    expect(await game.shows(SNIPER), `then "${game.calloutOf(SNIPER)}"`);
    await game.runCallout();
    expect(game.shownStyles().length === 0, "and nothing shows after the last one");
    await game.stop();
    const again = await startGame(store);
    await again.play();
    await again.driver.step(Math.ceil(config.flow.stageIntroMs / FRAME_MS) + SETTLE_FRAMES);
    expect(again.shownStyles().length === 0, "a new session does not repeat them");
    await again.stop();
}

async function checkHeavyAndReset(): Promise<void> {
    log("--- the heavy is introduced on its stage, and a progress reset introduces every type again");
    const store = storeWith(TIPS_SEEN, [CAMPAIGN_DOCUMENT, {[NORMAL]: {reachedStages: HEAVY_STAGE}}], [SEEN_BOT_STYLES_DOCUMENT, {styles: ALL_STYLES.slice(RUSHER, HEAVY)}]), game = await startGame(store);
    await game.play();
    expect(await game.shows(HEAVY) && game.calloutOf(HEAVY).includes(`${game.driver.config.tankKinds[1].hitPoints} hits`), `"${game.calloutOf(HEAVY)}" shows with the heavy's hit points`);
    await game.runCallout();
    await game.saveData.flush();
    expect(store.texts.has(SEEN_BOT_STYLES_DOCUMENT.key) && game.shownStyles().length === 0, "and is remembered");
    resetTanksProgress(game.world);
    await game.saveData.flush();
    expect(!store.texts.has(SEEN_BOT_STYLES_DOCUMENT.key) && await game.shows(RUSHER), "a reset erases the seen types and they show again");
    await game.stop();
}

async function checkSurvivalAndDamage(): Promise<void> {
    log("--- survival introduces the types too, and damaged data counts as nothing seen");
    const game = await startGame(storeWith(TIPS_SEEN, [SEEN_BOT_STYLES_DOCUMENT, {styles: "rusher"}]));
    expect(warnings.some(text => text.includes(`"${SEEN_BOT_STYLES_DOCUMENT.key}"`) && text.includes("unreadable")), "damaged data warns");
    await game.focus(TanksMenuAction.Mode);
    await game.tap(Key.Right);
    await game.play();
    expect(game.driver.state.survival && await game.shows(RUSHER), "wave 1 introduces the rusher");
    await game.runCallout();
    expect(game.shownStyles().length === 0, "and no type that is not there yet");
    await game.stop();
}

async function main(): Promise<void> {
    await checkFirstStage();
    await checkHeavyAndReset();
    await checkSurvivalAndDamage();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks bot callouts integration failures`);
        process.exit(1);
    }
    log("tanks bot callouts integration test OK");
    process.exit(0);
}

void main();
