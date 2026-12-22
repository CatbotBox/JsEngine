import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {GamepadButton, Key, NO_MODIFIERS, PointerKind} from "../../../src/engine/input";
import {NOT_IN_TREE, UiFocus, UiRect, UiTreeIndex} from "../../../src/engine/ui";
import {HALF} from "../../../src/engine/math/units";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/config";
import {SwarmGameOverAction, SwarmGameOverButton} from "../../../demo/swarm/scripts/ui/gameOver/gameOverComponents";
import {enabledMenuActionOf} from "../../../demo/swarm/scripts/ui/menuButtons";
import {HighScoreMode} from "../../../demo/swarm/scripts/progress/highScores";
import {recordHighScore, UnlockedOption, unlockOption} from "../../../demo/swarm/scripts/progress/progress";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {unlockEverySwarmOption} from "../../support/swarm/progress";
import {openPauseMenu} from "../../support/swarm/pauseChecks";
import {pressPointerAt, startRunFromTitle} from "../../support/swarm/titleChecks";
import {FRAME_MS, NO_KEYS, SETTLE_FRAMES, TERMINAL_SIZE} from "../../support/swarm/testConstants";

const EMPTY_SPACE_UNITS = 1;
const OVER_SCORE = 4200;
const OVER_WAVE = 3;
const BEST_NORMAL_WAVE = 9;
const BEST_COMBO = 7;
const TABLE_SIZE = 10;
const DELAY_MARGIN_FRAMES = 4;
const MASH_INTERVAL_FRAMES = 10;
const HELD_FRAMES = 20;
const MAX_TITLE_FRAMES = 30;
const NEXT_UNLOCK = "NEXT UNLOCK";
const BULWARK_LINE = `NEXT UNLOCK  BULWARK - reach wave 5 (best wave ${OVER_WAVE})`;
const STRIKER_LINE = `NEXT UNLOCK  STRIKER - defeat the Juggernaut (wave 10, best ${OVER_WAVE})`;
const HARD_LINE = `NEXT UNLOCK  HARD - clear wave 10 on Normal (best wave ${BEST_NORMAL_WAVE})`;
const CUSTOM_RUN_NOTE = "CUSTOM RUN   score and unlocks not recorded";

interface GameOverRun {
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
    readonly platform: MemoryPlatform;
    readonly screen: TerminalScreen;
}

async function startRun(): Promise<GameOverRun> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    const driver = new SwarmDriver(world, () => {
        hostCommands.drain();
        screen.write(terminal.text());
        terminal.clear();
    });
    driver.connectPad();
    driver.step(SETTLE_FRAMES);
    await startRunFromTitle(driver);
    driver.runUntil(() => driver.state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    return {world, driver, platform, screen};
}

function delayFrames(world: DebugWorld): number {
    return Math.ceil(world.resources.get(SwarmConfig).hud.gameOver.confirmDelayMs / FRAME_MS) + DELAY_MARGIN_FRAMES;
}

function endRun(driver: SwarmDriver): void {
    driver.state.score = OVER_SCORE;
    driver.state.wave = OVER_WAVE;
    driver.state.phase = SwarmPhase.GameOver;
    driver.step(SETTLE_FRAMES);
}

function endRunPastDelay(run: GameOverRun): void {
    endRun(run.driver);
    run.driver.step(delayFrames(run.world));
}

function buttonOf(world: DebugWorld, action: SwarmGameOverAction): Entity {
    const query = new EntityQuery(world, [SwarmGameOverButton]), found: Entity[] = [];
    query.stream({read: {button: SwarmGameOverButton}}, {includeEntity: true}).forEach(({entity, button}) => {
        if (button.action === action) found.push(entity);
    });
    query.dispose();
    if (found.length !== 1) throw new Error(`expected one game over ${action} button, found ${found.length}`);
    return found[0];
}

function pressButton(run: GameOverRun, action: SwarmGameOverAction, pointerKind: PointerKind): void {
    const button = buttonOf(run.world, action), rect = run.world.entityManager.getComponent<UiRect>(button, UiRect), tree = run.world.resources.get(UiTreeIndex);
    const node = tree.indexOf(button);
    if (rect === undefined || node === NOT_IN_TREE) throw new Error(`the game over ${action} button is not laid out`);
    const scale = tree.scaleOf(node);
    pressPointerAt(run.world, run.driver, (rect.x + rect.width * HALF) * scale, (rect.y + rect.height * HALF) * scale, pointerKind);
}

function focusedAction(world: DebugWorld): SwarmGameOverAction | undefined {
    return enabledMenuActionOf(world, world.resources.getOrCreate(UiFocus).focused, SwarmGameOverButton);
}

function holdRepeating(driver: SwarmDriver, key: Key, frames: number): void {
    for (let frame = 0; frame < frames; frame++) {
        driver.input.enqueue({type: "keyDown", key, repeat: true, ...NO_MODIFIERS});
        driver.step();
    }
}

async function reachesTitle(driver: SwarmDriver): Promise<boolean> {
    for (let frame = 0; frame < MAX_TITLE_FRAMES && driver.state.phase !== SwarmPhase.Title; frame++) {
        await pendingWorkSettled();
        driver.step();
    }
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    return driver.state.phase === SwarmPhase.Title;
}

async function checkDelay(): Promise<void> {
    log("--- Swarm game over ignores confirms right after the run ends");
    const run = await startRun(), {world, driver, screen} = run, state = driver.state;
    endRun(driver);
    expect(screen.text().includes("RETRY") && screen.text().includes("TITLE") && screen.text().includes("press R to restart"), "game over shows RETRY and TITLE above the restart prompt");
    for (let frame = 0; frame + SETTLE_FRAMES + MASH_INTERVAL_FRAMES < delayFrames(world) - DELAY_MARGIN_FRAMES; frame += MASH_INTERVAL_FRAMES) {
        driver.tap(Key.Enter);
        driver.tap(Key.Space);
        driver.tapPad(GamepadButton.South);
        driver.step(MASH_INTERVAL_FRAMES);
    }
    expect(state.phase === SwarmPhase.GameOver && focusedAction(world) === undefined, `mashing Enter, Space and the pad's South inside the delay restarts nothing (${state.phase})`);
    driver.step(delayFrames(world));
    expect(state.phase === SwarmPhase.GameOver && focusedAction(world) === SwarmGameOverAction.Retry, "after the delay RETRY is focused and still nothing has restarted");
    driver.tap(Key.Enter);
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Playing && state.score === 0, `Enter on RETRY starts a fresh run (${state.phase}, score ${state.score})`);

    endRun(driver);
    pressButton(run, SwarmGameOverAction.Title, PointerKind.Mouse);
    pressButton(run, SwarmGameOverAction.Retry, PointerKind.Touch);
    pressPointerAt(world, driver, EMPTY_SPACE_UNITS, EMPTY_SPACE_UNITS, PointerKind.Touch);
    expect(state.phase === SwarmPhase.GameOver, "clicks and taps inside the delay do nothing, on a button or beside it");
    driver.tap(Key.R);
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Playing, "R restarts even inside the delay");

    driver.hold([Key.Space]);
    driver.step();
    endRun(driver);
    holdRepeating(driver, Key.Space, delayFrames(world) + HELD_FRAMES);
    expect(state.phase === SwarmPhase.GameOver, "Space held since before the run ended never presses RETRY, repeating or not");
    driver.hold(NO_KEYS);
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.GameOver && focusedAction(world) === SwarmGameOverAction.Retry, "letting go of it only focuses RETRY");
    driver.tap(Key.Space);
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Playing, "a fresh Space presses it");
    world.stop();
}

async function checkButtons(): Promise<void> {
    log("--- Swarm game over buttons");
    const run = await startRun(), {world, driver, platform} = run, state = driver.state;
    endRunPastDelay(run);
    const moves: readonly (readonly [Key, SwarmGameOverAction])[] = [
        [Key.D, SwarmGameOverAction.Title], [Key.Left, SwarmGameOverAction.Retry], [Key.S, SwarmGameOverAction.Title], [Key.Down, SwarmGameOverAction.Retry], [Key.W, SwarmGameOverAction.Title],
    ];
    const followed = moves.every(([key, action]) => {
        driver.tap(key);
        driver.step(SETTLE_FRAMES);
        return focusedAction(world) === action;
    });
    expect(followed, "WASD and the arrows move between RETRY and TITLE");
    driver.tapPad(GamepadButton.DPadLeft);
    driver.step(SETTLE_FRAMES);
    driver.tapPad(GamepadButton.South);
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Playing, "the pad moves to RETRY and South presses it");

    endRunPastDelay(run);
    pressButton(run, SwarmGameOverAction.Retry, PointerKind.Mouse);
    expect(state.phase === SwarmPhase.Playing, "a mouse click on RETRY restarts");
    endRunPastDelay(run);
    pressButton(run, SwarmGameOverAction.Retry, PointerKind.Touch);
    expect(state.phase === SwarmPhase.Playing, "a tap on RETRY restarts");
    endRunPastDelay(run);
    pressPointerAt(world, driver, EMPTY_SPACE_UNITS, EMPTY_SPACE_UNITS, PointerKind.Touch);
    expect(state.phase === SwarmPhase.Playing, "a tap beside the buttons restarts as before");

    endRunPastDelay(run);
    pressButton(run, SwarmGameOverAction.Title, PointerKind.Touch);
    expect(await reachesTitle(driver), `a tap on TITLE returns to the title without restarting (${state.phase})`);
    await startRunFromTitle(driver);
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    endRunPastDelay(run);
    driver.tap(Key.D);
    driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    driver.step();
    expect(await reachesTitle(driver) && platform.quitCount === 0, "Enter on TITLE returns to the title too");
    world.stop();
}

async function checkNextUnlock(): Promise<void> {
    log("--- Swarm game over next unlock");
    const run = await startRun(), {world, driver, screen} = run;
    const shows = (line: string) => {
        endRun(driver);
        const shown = screen.text().includes(line);
        driver.tap(Key.R);
        driver.step(SETTLE_FRAMES);
        return shown;
    };
    expect(shows(BULWARK_LINE), `a new player sees "${BULWARK_LINE}"`);
    unlockOption(world, UnlockedOption.Ship, "BULWARK");
    expect(shows(STRIKER_LINE), `with the BULWARK unlocked it is "${STRIKER_LINE}"`);
    unlockOption(world, UnlockedOption.Ship, "STRIKER");
    recordHighScore(world, HighScoreMode.Solo, "NORMAL", {score: OVER_SCORE, wave: BEST_NORMAL_WAVE, ship: "BULWARK", bestCombo: BEST_COMBO, date: "2026-12-01"}, TABLE_SIZE);
    expect(shows(HARD_LINE), `then "${HARD_LINE}", with the best wave of the saved scores`);
    driver.state.customRun = true;
    endRun(driver);
    expect(!screen.text().includes(NEXT_UNLOCK) && screen.text().includes(CUSTOM_RUN_NOTE), "a custom run names no unlock and keeps its note");
    driver.tap(Key.R);
    driver.step(SETTLE_FRAMES);
    unlockEverySwarmOption(world);
    endRun(driver);
    expect(!screen.text().includes(NEXT_UNLOCK) && screen.text().includes("GAME OVER"), "with everything unlocked the line is gone");
    world.stop();
}

async function checkPauseNote(): Promise<void> {
    log("--- Swarm pause note");
    const {world, driver, screen} = await startRun();
    driver.state.score = OVER_SCORE;
    openPauseMenu(driver);
    const panelNote = screen.text().split("\n").some(line => line.includes("║ ") && line.includes(`WAVE ${driver.state.wave}   SCORE ${OVER_SCORE}`));
    expect(panelNote && !screen.text().includes("the game is paused"), "the pause menu shows the wave and score under its title");
    world.stop();
}

async function main(): Promise<void> {
    await checkDelay();
    await checkButtons();
    await checkNextUnlock();
    await checkPauseNote();
    finishSwarmTest("swarm game over menu");
}

void main();
