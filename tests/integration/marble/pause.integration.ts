import {GamepadButton, Key} from "../../../src/engine/input";
import {MarblePhase} from "../../../demo/marble/generated/config";
import {secondsText} from "../../../demo/marble/scripts/levels";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {FRAME_MS} from "../../support/marble/driver";
import type {MarbleDriver} from "../../support/marble/driver";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const LANES_PLATFORM = "platform";
const ROLL_FRAMES = 40;
const PAUSED_FRAMES = 120;
const AFTER_RESUME_FRAMES = 29;
const NO_QUITS = 0;
const ONE_QUIT = 1;
const NOTHING = 0;
const SILENT = 0;
const PAUSED_TEXT = "P A U S E D";
const ROLL_FILE = "roll.wav";
const PAUSE_PANEL = "pausePanel";
const RESULTS_PANEL = "resultsPanel";
const ROLL_KEYS: readonly Key[] = [Key.W, Key.D];
const NO_KEYS: readonly Key[] = [];

interface Snapshot {
    readonly marble: string;
    readonly platform: string;
    readonly elapsedMs: number;
    readonly tilt: string;
}

function snapshot(driver: MarbleDriver): Snapshot {
    const marble = driver.marble(), platform = driver.platform(LANES_PLATFORM), state = driver.state;
    return {
        marble: [marble.x, marble.y, marble.z, marble.vx, marble.vz].join(","),
        platform: [platform.x, platform.y, platform.z, platform.vx, platform.vz].join(","),
        elapsedMs: state.elapsedMs,
        tilt: [state.tiltForwardRad, state.tiltRightRad].join(","),
    };
}

function sameSnapshot(first: Snapshot, second: Snapshot): boolean {
    return first.marble === second.marble && first.platform === second.platform && first.elapsedMs === second.elapsedMs && first.tilt === second.tilt;
}

function audioIsRolling(session: MarbleSession): boolean {
    return session.hostCommands.latestGainOf(ROLL_FILE) > SILENT;
}

function pauseAction(driver: MarbleDriver): MarbleMenuAction | undefined {
    return driver.focusedButton()?.action;
}

async function startLanes(): Promise<MarbleSession> {
    const session = await startCellsMarble(progressStore([], ["lanes"]));
    expect(await session.driver.startLevelFromTitle(LANES_LEVEL), "the lanes start from the title");
    return session;
}

async function runRoll(pauseInBetween: boolean): Promise<Snapshot> {
    const session = await startLanes(), {driver} = session;
    driver.hold(ROLL_KEYS);
    driver.step(ROLL_FRAMES);
    if (pauseInBetween) {
        driver.press(Key.Escape);
        driver.step(PAUSED_FRAMES);
        driver.press(Key.Escape);
    } else {
        driver.step();
    }
    driver.step(AFTER_RESUME_FRAMES);
    const result = snapshot(driver);
    session.world.stop();
    return result;
}

async function checkFreeze(): Promise<void> {
    log("--- the pause menu freezes the level and resumes it exactly");
    const session = await startLanes(), {driver} = session;
    driver.hold(ROLL_KEYS);
    driver.step(ROLL_FRAMES);
    const before = snapshot(driver);
    expect(before.elapsedMs > NOTHING && audioIsRolling(session), `the marble rolls and the clock runs before the pause (${before.elapsedMs.toFixed(0)} ms)`);
    driver.press(Key.Escape);
    expect(driver.state.paused && sameSnapshot(before, snapshot(driver)), "Esc pauses in the same frame");
    driver.step(PAUSED_FRAMES);
    expect(sameSnapshot(before, snapshot(driver)), "the marble, the platform, the tilt and the clock stay frozen while the menu is open");
    expect(session.hostCommands.latestGainOf(ROLL_FILE) === SILENT, `the roll goes silent while paused (${session.hostCommands.latestGainOf(ROLL_FILE)})`);
    expect(session.platform.quitCount === NO_QUITS, "Esc during play does not quit");
    const text = session.screen();
    expect(text.includes(PAUSED_TEXT) && ["Resume", "Restart level", "Level select", "Settings", "Quit game"].every(label => text.includes(label)), "the pause menu lists its buttons");
    expect(text.includes(`Level 2: ${driver.config.levels[LANES_LEVEL].name}   Time ${secondsText(before.elapsedMs)} s`), "the HUD stays with the frozen clock");
    expect(fitsScreen(panelArea(session.world, PAUSE_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the pause panel fits 80x24");
    driver.press(Key.R);
    expect(driver.state.paused && sameSnapshot(before, snapshot(driver)), "R does nothing while paused");
    driver.hold(NO_KEYS);
    driver.step();
    expect(pauseAction(driver) === MarbleMenuAction.Resume, `the pause menu focuses Resume (${pauseAction(driver)})`);
    const downs = [MarbleMenuAction.RestartLevel, MarbleMenuAction.LevelSelect, MarbleMenuAction.OpenSettings, MarbleMenuAction.QuitGame, MarbleMenuAction.Resume];
    for (const expected of downs) {
        driver.press(Key.Down);
        expect(pauseAction(driver) === expected, `Down moves the focus to ${expected} (${pauseAction(driver)})`);
    }
    driver.press(Key.Up);
    expect(pauseAction(driver) === MarbleMenuAction.QuitGame, "Up wraps to Quit game");
    driver.press(Key.Down);
    driver.press(Key.Escape);
    const resumed = snapshot(driver);
    expect(!driver.state.paused && resumed.elapsedMs === before.elapsedMs + FRAME_MS, `Esc resumes and the clock goes on from where it stopped (${resumed.elapsedMs.toFixed(1)} ms)`);
    driver.step();
    expect(snapshot(driver).marble !== resumed.marble, "the marble moves again after the pause");
    session.world.stop();

    const paused = await runRoll(true), straight = await runRoll(false);
    expect(sameSnapshot(paused, straight), `a paused run ends exactly where the same run without a pause does (${paused.marble} vs ${straight.marble})`);
}

async function checkPauseButtons(): Promise<void> {
    log("--- each pause button does its job");
    const session = await startLanes(), {driver} = session;
    driver.hold(ROLL_KEYS);
    driver.step(ROLL_FRAMES);
    driver.hold(NO_KEYS);
    driver.press(Key.P);
    driver.settleMenu();
    expect(driver.state.paused, "P pauses");
    driver.press(Key.Enter);
    expect(!driver.state.paused, "Enter on Resume resumes");
    driver.connectPad();
    driver.tapPad(GamepadButton.Start);
    expect(driver.state.paused, "Start on a pad pauses");
    driver.tapPad(GamepadButton.East);
    expect(!driver.state.paused, "B on a pad resumes");
    driver.press(Key.P);
    driver.settleMenu();
    driver.press(Key.P);
    expect(!driver.state.paused, "P resumes too");

    driver.press(Key.Escape);
    driver.settleMenu();
    expect(driver.click(driver.button(MarbleMenuAction.RestartLevel)), "Restart level is clicked");
    expect(await driver.levelLoaded(), "Restart level reloads the level");
    expect(!driver.state.paused && driver.state.levelIndex === LANES_LEVEL && driver.state.elapsedMs === NOTHING && driver.state.falls === NOTHING, "the restarted level starts fresh and unpaused");
    driver.hold(ROLL_KEYS);
    driver.step(ROLL_FRAMES);
    driver.hold(NO_KEYS);
    expect(driver.state.elapsedMs > NOTHING && audioIsRolling(session), "the restarted level runs again");

    driver.press(Key.Escape);
    driver.settleMenu();
    driver.press(Key.Down);
    driver.press(Key.Down);
    expect(pauseAction(driver) === MarbleMenuAction.LevelSelect, "Level select is focused");
    driver.press(Key.Enter);
    const lanesTimes = driver.config.levels[LANES_LEVEL].medalTimes;
    expect(await driver.titleSceneShown() && session.screen().includes(`Gold ${secondsText(lanesTimes.goldMs)} s`), "the title shows the level's medal times in its first frame");
    expect(await driver.titleLoaded(), "Level select returns to the title");
    expect(driver.titlePage() === TitlePage.Levels && driver.focusedButton()?.action === MarbleMenuAction.StartLevel && driver.focusedButton()?.levelIndex === LANES_LEVEL && !driver.state.paused, "the title opens on the Levels page with the level just left focused");
    session.driver.step();
    expect(session.hostCommands.latestGainOf(ROLL_FILE) === SILENT, "the roll stays silent on the title");

    expect(await driver.startLevelFromTitle(LANES_LEVEL), "the lanes start again");
    driver.tapPad(GamepadButton.Start);
    driver.settleMenu();
    driver.tapPad(GamepadButton.DPadUp);
    expect(pauseAction(driver) === MarbleMenuAction.QuitGame, "D-pad up wraps to Quit game");
    driver.tapPad(GamepadButton.South);
    expect(session.platform.quitCount === ONE_QUIT, `Quit game quits (${session.platform.quitCount})`);
    session.world.stop();
}

async function checkResultsButtons(): Promise<void> {
    log("--- the results buttons and keys");
    const session = await startCellsMarble(progressStore([], []));
    const {driver} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL) && playFirstRoll(driver), "the first level is won");
    driver.release();
    driver.awaitResults();
    expect(fitsScreen(panelArea(session.world, RESULTS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the results panel fits 80x24");
    expect(pauseAction(driver) === MarbleMenuAction.NextLevel, "the results focus Next level");
    driver.press(Key.Escape);
    expect(driver.state.phase === MarblePhase.Won && !driver.state.paused && session.platform.quitCount === NO_QUITS, "Esc on the results neither pauses nor quits");
    driver.press(Key.Down);
    expect(pauseAction(driver) === MarbleMenuAction.RestartLevel, "Down moves to Retry");
    driver.press(Key.Down);
    expect(pauseAction(driver) === MarbleMenuAction.LevelSelect, "Down moves to Level select");
    driver.press(Key.Up);
    driver.press(Key.Enter);
    expect(await driver.levelLoaded() && driver.state.levelIndex === FIRST_LEVEL && driver.state.elapsedMs === NOTHING, "Enter on Retry plays the level again");
    expect(playFirstRoll(driver), "the level is won again");
    driver.release();
    driver.awaitResults();
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadUp);
    expect(pauseAction(driver) === MarbleMenuAction.LevelSelect, "D-pad up wraps to Level select");
    driver.tapPad(GamepadButton.South);
    expect(await driver.titleLoaded(), "A on Level select returns to the title");
    expect(driver.click(driver.button(MarbleMenuAction.StartLevel, LANES_LEVEL)) && await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "the unlocked lanes start from the title");
    session.world.stop();
}

async function main(): Promise<void> {
    await checkFreeze();
    await checkPauseButtons();
    await checkResultsButtons();
    finishMarbleTest("marble pause and results");
}

void main();
