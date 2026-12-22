import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {TextColor} from "../../../src/engine/rendering";
import {UiText} from "../../../src/engine/ui";
import {GamepadButton, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import type {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import type {TankSnapshot} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TanksPhase} from "../../../demo/tanks/generated/config";
import type {ArenaConfig, BotSpawnPoint, StageConfig} from "../../../demo/tanks/generated/config";
import {Crate, Shell, TankRound} from "../../../demo/tanks/scripts/components";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {TanksHud} from "../../../demo/tanks/scripts/hud/hudComponents";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";

const TERMINAL_SIZE = {columns: 80, rows: 24};
const FRAMES_PER_SECOND = 60;
const SETTLE_FRAMES = 5;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const STAGE_CLEAR_FRAMES = 6 * FRAMES_PER_SECOND;
const PAUSE_FRAMES = 2 * FRAMES_PER_SECOND;
const DRIVE_FRAMES = 10;
const RESUME_FRAMES = 2;
const FROZEN_CHECK_FRAMES = 30;
const PHASE_CHANGE_FRAMES = 10;
const LAST_LIFE_BANNER_FRAMES = 4 * FRAMES_PER_SECOND;
const ONE_LIFE = 1;
const LAST_LIFE_ROW = 2;
const BOX_CORNERS: readonly string[] = ["╔", "╗", "╚", "╝"];
const MENU_BUTTONS = 4;
const FIRST_STAGE = 0;
const SECOND_STAGE = 1;
const FIRST_STAGE_NUMBER = 1;
const FIRST_SPAWN_POINT = 0;
const FIRST_LOGO_LINE = 0;
const PAD_KILLS = 2;
const NO_POINTS = 0;
const NO_KILLS = 0;
const NO_SHELLS = 0;
const NO_PLAYS = 0;
const ATTRACT_FRAMES = 10 * FRAMES_PER_SECOND;
const FIRE_SOUND = "fire.wav";
const ONE_ROUND = 1;
const ONE_QUIT = 1;
const NO_QUITS = 0;
const NO_PROTECTION = 0;
const LINE_BREAK = "\n";
const STYLE_SEPARATOR = ",";
const CTRL = {...NO_MODIFIERS, ctrl: true};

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
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(recorder);

interface Game {
    readonly world: DebugWorld;
    readonly platform: MemoryPlatform;
    readonly driver: TanksDriver;
}

async function startGame(): Promise<Game> {
    const platform = projectPlatform(), terminal = new MemoryTerminal(TERMINAL_SIZE);
    const world = new App({platform}).createDebugWorld();
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    return {world, platform, driver: new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows))};
}

function rowWith(driver: TanksDriver, text: string): string {
    return driver.screenText().split(LINE_BREAK).find(row => row.includes(text)) ?? "";
}

function rowOf(driver: TanksDriver, text: string): number {
    return driver.screenText().split(LINE_BREAK).findIndex(row => row.includes(text));
}

function stageOf(driver: TanksDriver, index: number): StageConfig {
    return driver.config.stages[index];
}

function arenaOfStage(driver: TanksDriver, index: number): ArenaConfig {
    return driver.config.arenas[stageOf(driver, index).arena];
}

function botStylesOf(tanks: readonly TankSnapshot[]): string {
    return tanks.map(tank => tank.botStyle).sort().join(STYLE_SEPARATOR);
}

function lineupStylesOf(bots: readonly BotSpawnPoint[]): string {
    return bots.map(bot => bot.style).sort().join(STYLE_SEPARATOR);
}

function snapshotOf(tanks: readonly TankSnapshot[]): string {
    return JSON.stringify(tanks);
}

async function chooseWithKeys(driver: TanksDriver, action: TanksMenuAction): Promise<boolean> {
    for (let press = 0; press < MENU_BUTTONS && driver.focusedAction() !== action; press++) {
        driver.tap(Key.Down);
        await driver.step();
    }
    const focused = driver.focusedAction() === action;
    driver.tap(Key.Enter);
    await driver.step();
    return focused;
}

function playing(driver: TanksDriver, stage: number): Promise<boolean> {
    return driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.state.stage === stage && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
}

async function onTitle(driver: TanksDriver): Promise<boolean> {
    const back = await driver.runUntil(() => driver.state.phase === TanksPhase.Title && driver.activeScene() === TITLE_SCENE_FILE && driver.ownTank() === undefined, MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    return back;
}

async function checkTitle(driver: TanksDriver, sounds: TankSoundLog): Promise<void> {
    await driver.step(SETTLE_FRAMES);
    const text = driver.screenText(), title = driver.config.hud.title, attractBots = driver.config.attract.bots.length;
    expect(driver.state.phase === TanksPhase.Title && driver.activeScene() === TITLE_SCENE_FILE && driver.ownTank() === undefined
        && text.includes(title.logoLines[FIRST_LOGO_LINE].trim()) && text.includes("PLAY") && text.includes("QUIT") && text.includes(title.recordsPlaceholder)
        && driver.focusedAction() === TanksMenuAction.Play,
    "the game starts on the title screen: logo, PLAY focused above QUIT, the records line, no player tank");
    const parked = snapshotOf(driver.bots());
    const fired = await driver.runUntil(() => driver.countOf(Shell) > NO_SHELLS, ATTRACT_FRAMES);
    expect(driver.bots().length === attractBots && snapshotOf(driver.bots()) !== parked && fired && sounds.playsOf(FIRE_SOUND).length === NO_PLAYS,
        `${attractBots} attract bots drive and fire at each other behind the title, without sound`);
    driver.tap(Key.Down);
    await driver.step();
    const modeFocused = driver.focusedAction() === TanksMenuAction.Mode;
    driver.tap(Key.Down);
    await driver.step();
    const difficultyFocused = driver.focusedAction() === TanksMenuAction.Difficulty;
    driver.tap(Key.Up);
    await driver.step();
    driver.tap(Key.Up);
    await driver.step();
    expect(modeFocused && difficultyFocused && driver.focusedAction() === TanksMenuAction.Play, "Down and Up move the title focus between PLAY and the MODE and DIFFICULTY rows below it");
}

async function checkPlay(driver: TanksDriver): Promise<void> {
    driver.tap(Key.Enter);
    const started = await playing(driver, FIRST_STAGE);
    await driver.step(SETTLE_FRAMES);
    const stage = stageOf(driver, FIRST_STAGE), arena = arenaOfStage(driver, FIRST_STAGE), own = driver.ownTank();
    expect(started && driver.activeScene() === arena.scene && botStylesOf(driver.bots()) === lineupStylesOf(stage.bots) && driver.countOf(Crate) === arena.cratePoints.length
        && own?.x === arena.spawnPoints[FIRST_SPAWN_POINT].xUnits && own.y === arena.spawnPoints[FIRST_SPAWN_POINT].yUnits,
    `Enter on PLAY loads the first stage's arena (${driver.activeScene()}) with its bot lineup, crates and the player at its spawn point`);
    const stages = driver.config.stages.length, top = rowWith(driver, `STAGE ${FIRST_STAGE_NUMBER}/${stages}`), bottom = rowWith(driver, "Esc pause");
    expect([`KILLS 0/${stage.killsToWin}`, `LIVES ${stage.botKillsToWin}`, "SCORE 0"].every(part => top.includes(part)),
        `the 80x24 HUD's top row shows the stage, the kill count, the lives left and the score: "${top.trim()}"`);
    expect(driver.screenText().includes(`destroy ${stage.killsToWin} tanks`), `the stage intro banner names the goal, destroy ${stage.killsToWin} tanks`);
    expect(["WASD/arrows move   Space fire   Esc pause", `arena: ${arena.name}`].every(part => bottom.includes(part)) && bottom.length <= TERMINAL_SIZE.columns,
        `the 80x24 HUD's bottom row fits the controls and the arena name: "${bottom.trim()}"`);
}

async function checkPauseFreezes(driver: TanksDriver, platform: MemoryPlatform): Promise<void> {
    driver.hold([Key.W]);
    await driver.step(DRIVE_FRAMES);
    const protectionLeft = driver.ownTank()!.protectedUntilTick - driver.tick();
    driver.tap(Key.Escape);
    await driver.step();
    const frozen = snapshotOf(driver.tanks()), frozenTick = driver.tick();
    await driver.step(PAUSE_FRAMES);
    expect(driver.state.paused && driver.menuShows(TanksMenuAction.Resume) && snapshotOf(driver.tanks()) === frozen && driver.tick() === frozenTick && platform.quitCount === NO_QUITS,
        `Esc opens the pause menu instead of quitting and freezes every tank for ${PAUSE_FRAMES} frames while forward stays held`);
    const text = driver.screenText();
    expect(text.includes("P A U S E D") && text.includes("RESTART STAGE") && text.includes(`STAGE ${FIRST_STAGE_NUMBER}/`) && driver.focusedAction() === TanksMenuAction.Resume,
        "the HUD keeps drawing under the pause menu, with RESUME focused");
    const before = driver.ownTank()!;
    driver.tap(Key.Escape);
    await driver.step(RESUME_FRAMES);
    const after = driver.ownTank()!, protectionLeftAfter = after.protectedUntilTick - driver.tick();
    expect(!driver.state.paused && !driver.menuShows(TanksMenuAction.Resume) && (after.x !== before.x || after.y !== before.y),
        "Esc in the pause menu resumes and the held tank drives on");
    expect(protectionLeftAfter > NO_PROTECTION && protectionLeftAfter <= protectionLeft,
        `the pause does not use up spawn protection (${protectionLeft} ticks left before, ${protectionLeftAfter} after)`);
    driver.hold([]);
}

async function checkStageClear(driver: TanksDriver): Promise<void> {
    const stage = stageOf(driver, FIRST_STAGE), scoring = driver.config.scoring, state = driver.state;
    driver.setPlayerKills(stage.killsToWin);
    const cleared = await driver.runUntil(() => state.phase === TanksPhase.StageClear, PHASE_CHANGE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const expectedScore = stage.killsToWin * scoring.pointsPerKill + scoring.stageClearPoints + state.quickPoints;
    expect(cleared && driver.screenText().includes(`STAGE ${FIRST_STAGE_NUMBER} CLEAR`) && state.kills === stage.killsToWin && state.quickPoints > NO_POINTS && state.score === expectedScore,
        `winning the round shows STAGE 1 CLEAR and scores kills, the clear bonus and the quick-clear bonus (${state.score} = ${expectedScore})`);
    const advanced = await driver.runUntil(() => state.phase === TanksPhase.Playing && state.stage === SECOND_STAGE && driver.ownTank() !== undefined, STAGE_CLEAR_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const second = stageOf(driver, SECOND_STAGE), arena = arenaOfStage(driver, SECOND_STAGE), own = driver.ownTank();
    expect(advanced && driver.activeScene() === arena.scene && botStylesOf(driver.bots()) === lineupStylesOf(second.bots) && driver.countOf(Crate) === arena.cratePoints.length
        && driver.countOf(TankRound) === ONE_ROUND && own?.x === arena.spawnPoints[FIRST_SPAWN_POINT].xUnits && own.y === arena.spawnPoints[FIRST_SPAWN_POINT].yUnits && own.kills === NO_KILLS,
    `after the banner stage 2 loads ${arena.scene} with its ${second.bots.length} bots, crates, a fresh round and the player at its spawn point`);
    expect(rowWith(driver, `STAGE ${SECOND_STAGE + FIRST_STAGE_NUMBER}/`).includes(`SCORE ${state.score}`), "the HUD shows stage 2 and the run's score");
}

function livesForeground(driver: TanksDriver): TextColor | undefined {
    const query = new EntityQuery(driver.world, [TanksHud]);
    let foreground: TextColor | undefined;
    query.stream({read: {hud: TanksHud}}).forEach(({hud}) => {
        foreground = driver.world.entityManager.getComponent<UiText>(hud.botScore, UiText)?.foreground;
    });
    query.dispose();
    return foreground;
}

async function checkLastLife(driver: TanksDriver): Promise<void> {
    const stage = stageOf(driver, SECOND_STAGE), look = driver.config.hud;
    const livesBefore = rowWith(driver, `STAGE ${SECOND_STAGE + FIRST_STAGE_NUMBER}/`), foregroundBefore = livesForeground(driver);
    driver.setBotKills(stage.botKillsToWin - ONE_LIFE);
    const warned = await driver.runUntil(() => driver.screenText().includes(look.lastLifeText), LAST_LIFE_BANNER_FRAMES);
    const text = driver.screenText();
    const top = rowWith(driver, `STAGE ${SECOND_STAGE + FIRST_STAGE_NUMBER}/`);
    expect(livesBefore.includes(`LIVES ${stage.botKillsToWin}`) && foregroundBefore === TextColor.packedRgb(look.textRgb),
        `stage 2 starts with ${stage.botKillsToWin} lives in the HUD's text colour: "${livesBefore.trim()}"`);
    expect(warned && top.includes(`LIVES ${ONE_LIFE}`) && livesForeground(driver) === TextColor.packedRgb(look.lastLifeRgb),
        `one bot kill from the bots' target, LIVES 1 turns the warning colour and a LAST LIFE callout shows: "${top.trim()}"`);
    expect(rowOf(driver, look.lastLifeText) === LAST_LIFE_ROW && !BOX_CORNERS.some(corner => text.includes(corner)),
        `the callout sits on row ${LAST_LIFE_ROW} under the HUD bar with no box over the arena`);
    const cleared = await driver.runUntil(() => !driver.screenText().includes(look.lastLifeText), LAST_LIFE_BANNER_FRAMES);
    expect(cleared && rowWith(driver, `STAGE ${SECOND_STAGE + FIRST_STAGE_NUMBER}/`).includes(`LIVES ${ONE_LIFE}`), "the LAST LIFE callout goes away while LIVES 1 stays");
}

async function checkGameOver(driver: TanksDriver): Promise<void> {
    const state = driver.state, stage = stageOf(driver, SECOND_STAGE), arena = arenaOfStage(driver, SECOND_STAGE), score = state.score, kills = state.kills;
    driver.setBotKills(stage.botKillsToWin);
    const over = await driver.runUntil(() => state.phase === TanksPhase.GameOver && driver.menuShows(TanksMenuAction.Retry), PHASE_CHANGE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const frozen = snapshotOf(driver.tanks());
    await driver.step(FROZEN_CHECK_FRAMES);
    const text = driver.screenText(), stages = driver.config.stages.length;
    expect(over && text.includes("G A M E   O V E R") && text.includes(`reached stage ${SECOND_STAGE + FIRST_STAGE_NUMBER}/${stages}: ${arena.name}`)
        && text.includes(`kills ${kills}   score ${score}`) && state.score === score && driver.focusedAction() === TanksMenuAction.Retry,
    `the bots reaching their kill target end the run on GAME OVER with the stage reached, kills and score (${kills} kills, ${score} points), RETRY focused`);
    expect(snapshotOf(driver.tanks()) === frozen, "the arena holds still behind the game over screen");
}

async function checkRetry(driver: TanksDriver): Promise<void> {
    driver.tap(Key.Enter);
    const labelled = driver.screenText().includes(driver.config.hud.retryStageButton), retried = await playing(driver, SECOND_STAGE);
    await driver.step(SETTLE_FRAMES);
    const state = driver.state;
    expect(labelled && retried && state.score === NO_POINTS && state.kills === NO_KILLS && driver.activeScene() === arenaOfStage(driver, SECOND_STAGE).scene
        && !driver.menuShows(TanksMenuAction.Retry) && driver.bots().length === stageOf(driver, SECOND_STAGE).bots.length,
    "RETRY STAGE restarts the lost stage 2 with the score and kills reset");
}

async function checkQuitToTitle(driver: TanksDriver, platform: MemoryPlatform): Promise<void> {
    driver.tap(Key.Escape);
    await driver.step(SETTLE_FRAMES);
    const chosen = await chooseWithKeys(driver, TanksMenuAction.QuitToTitle);
    const back = await onTitle(driver);
    expect(chosen && back && !driver.state.paused && platform.quitCount === NO_QUITS && driver.screenText().includes("PLAY") && driver.focusedAction() === TanksMenuAction.Play,
        "QUIT TO TITLE in the pause menu clears the arena and returns to the title screen without quitting");
}

async function checkPadOnly(driver: TanksDriver): Promise<void> {
    const state = driver.state, points = driver.config.scoring.pointsPerKill;
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadDown);
    await driver.step();
    const modeFocused = driver.focusedAction() === TanksMenuAction.Mode;
    driver.tapPad(GamepadButton.DPadUp);
    await driver.step();
    const playFocused = driver.focusedAction() === TanksMenuAction.Play;
    driver.tapPad(GamepadButton.South);
    const started = await playing(driver, SECOND_STAGE);
    expect(modeFocused && playFocused && started, "the d-pad moves the title focus and South on PLAY continues at stage 2, the furthest reached");
    driver.setPlayerKills(PAD_KILLS);
    await driver.step(SETTLE_FRAMES);
    const scoredBeforeRestart = state.score === PAD_KILLS * points;
    driver.tapPad(GamepadButton.Start);
    await driver.step(SETTLE_FRAMES);
    const paused = state.paused && driver.focusedAction() === TanksMenuAction.Resume;
    driver.tapPad(GamepadButton.DPadDown);
    await driver.step();
    const restartFocused = driver.focusedAction() === TanksMenuAction.RestartStage;
    driver.tapPad(GamepadButton.South);
    await driver.step();
    const restarted = await driver.runUntil(() => state.phase === TanksPhase.Playing && driver.ownTank()?.kills === NO_KILLS, MAX_SCENE_FRAMES);
    expect(scoredBeforeRestart && paused && restartFocused && restarted && !state.paused && state.stage === SECOND_STAGE && state.score === NO_POINTS && state.kills === NO_KILLS,
        "Start pauses, the d-pad reaches RESTART STAGE and South restarts the stage with the score it started with");
    driver.tapPad(GamepadButton.Start);
    await driver.step(SETTLE_FRAMES);
    const pausedAgain = state.paused;
    driver.tapPad(GamepadButton.East);
    await driver.step();
    expect(pausedAgain && !state.paused && !driver.menuShows(TanksMenuAction.Resume), "East backs out of the pause menu and resumes");
}

async function checkVictory(driver: TanksDriver): Promise<void> {
    const state = driver.state, last = driver.config.stages.length - FIRST_STAGE_NUMBER, arena = arenaOfStage(driver, last), lastStage = stageOf(driver, last);
    state.stage = last;
    driver.tap(Key.Escape);
    await driver.step(SETTLE_FRAMES);
    const chosen = await chooseWithKeys(driver, TanksMenuAction.RestartStage);
    const onLastStage = await playing(driver, last);
    await driver.step(SETTLE_FRAMES);
    expect(chosen && onLastStage && driver.activeScene() === arena.scene && driver.bots().length === lastStage.bots.length,
        `RESTART STAGE after jumping to the last stage loads ${arena.scene} with its ${lastStage.bots.length} bots`);
    driver.setPlayerKills(lastStage.killsToWin);
    const won = await driver.runUntil(() => state.phase === TanksPhase.Victory && driver.menuShows(TanksMenuAction.Retry), STAGE_CLEAR_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const text = driver.screenText(), stages = driver.config.stages.length;
    expect(won && text.includes("V I C T O R Y") && text.includes(`all ${stages} stages cleared`) && text.includes(`score ${state.score}`),
        "clearing the last stage shows the victory screen with the run's score");
    driver.tap(Key.Escape);
    await driver.step();
    const titleFocused = driver.focusedAction() === TanksMenuAction.QuitToTitle && state.phase === TanksPhase.Victory;
    driver.tap(Key.Escape);
    const back = await onTitle(driver);
    expect(titleFocused && back, "Esc on the victory screen focuses TITLE, and Esc again returns to the title screen");
}

async function checkTitleQuit(driver: TanksDriver, platform: MemoryPlatform): Promise<void> {
    driver.tap(Key.Escape);
    await driver.step();
    const focused = driver.focusedAction() === TanksMenuAction.QuitGame, quitsAfterFirstEscape = platform.quitCount;
    driver.tap(Key.Escape);
    await driver.step(SETTLE_FRAMES);
    expect(focused && quitsAfterFirstEscape === NO_QUITS && platform.quitCount === ONE_QUIT, "Esc on the title screen focuses QUIT, and Esc again quits");
}

async function checkCtrlCQuits(): Promise<void> {
    const {platform, driver} = await startGame();
    await driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    const started = await playing(driver, FIRST_STAGE);
    driver.tap(Key.C, CTRL);
    await driver.step(SETTLE_FRAMES);
    expect(started && platform.quitCount === ONE_QUIT, "Ctrl+C during play quits at once");
}

async function main(): Promise<void> {
    const {world, platform, driver} = await startGame();
    const sounds = new TankSoundLog();
    sounds.install(world);
    await checkTitle(driver, sounds);
    await checkPlay(driver);
    await checkPauseFreezes(driver, platform);
    await checkStageClear(driver);
    await checkLastLife(driver);
    await checkGameOver(driver);
    await checkRetry(driver);
    await checkQuitToTitle(driver, platform);
    await checkPadOnly(driver);
    await checkVictory(driver);
    await checkTitleQuit(driver, platform);
    await checkCtrlCQuits();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks flow integration failures`);
        process.exit(1);
    }
    log("tanks flow integration test OK");
    process.exit(0);
}

void main();
