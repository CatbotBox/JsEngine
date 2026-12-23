import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import type {Modifiers} from "../../../src/engine/input";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const WINDOWED = false;
const SWITCHABLE = true;
const PLAYER_ACTION = true;
const FREELY = false;
const SETTINGS_PANEL = "settingsPanel";
const FULLSCREEN_LABEL = "Fullscreen";
const BACK_LABEL = "Back";
const REPORT_FRAMES = 3;
const NO_QUITS = 0;
const ONE_QUIT = 1;
const QUIT_HINT = "Esc: quit";
const QUIT_BUTTON = "Quit game";
const RESUME_BUTTON = "Resume";
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const FIRST_PRESS = false;

function reportWindow(session: MarbleSession, fullscreen: boolean, fullscreenNeedsPlayerAction: boolean): void {
    session.world.resources.get(Input).enqueue({type: "windowState", fullscreen, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction});
    session.driver.step(REPORT_FRAMES);
}

async function openSettings({driver}: MarbleSession): Promise<void> {
    if (!await driver.titleLoaded()) throw new Error("the title did not load");
    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenSettings) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.settleMenu();
}

async function checkBrowserCells(): Promise<void> {
    log("--- the fullscreen row on a cells page");
    const session = await startCellsMarble(progressStore([], []));
    reportWindow(session, WINDOWED, PLAYER_ACTION);
    await openSettings(session);
    const text = session.screen();
    expect(text.includes(FULLSCREEN_LABEL) && text.includes(BACK_LABEL) && fitsScreen(panelArea(session.world, SETTINGS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the panel still fits 80x24 with the fullscreen row");
    session.world.stop();
}

function pressCopyChord(session: MarbleSession): void {
    session.world.resources.get(Input).enqueue({type: "keyDown", key: Key.C, repeat: FIRST_PRESS, ...CTRL});
    session.driver.step(REPORT_FRAMES);
}

async function startAndPause({driver}: MarbleSession): Promise<void> {
    while (driver.focusedButton()?.action !== MarbleMenuAction.Play) driver.press(Key.Down);
    driver.press(Key.Enter);
    if (!await driver.levelLoaded()) throw new Error("the level did not load");
    driver.press(Key.Escape);
    driver.settleMenu();
}

async function checkBrowserNeverQuits(): Promise<void> {
    log("--- a browser page offers no way to quit into a stopped page");
    const session = await startCellsMarble(progressStore([], [])), {driver, platform} = session;
    if (!await driver.titleLoaded()) throw new Error("the title did not load");
    reportWindow(session, WINDOWED, PLAYER_ACTION);
    expect(!session.screen().includes(QUIT_HINT), "the title hint leaves out quitting");
    driver.press(Key.Escape);
    driver.step(REPORT_FRAMES);
    expect(driver.onTitle && platform.quitCount === NO_QUITS, `Esc on the title does nothing (${platform.quitCount})`);
    pressCopyChord(session);
    expect(platform.quitCount === NO_QUITS, `Ctrl+C does nothing (${platform.quitCount})`);
    await startAndPause(session);
    const text = session.screen();
    expect(driver.state.paused && text.includes(RESUME_BUTTON) && !text.includes(QUIT_BUTTON), "the pause menu leaves out Quit game");
    driver.press(Key.Up);
    expect(driver.focusedButton()?.action === MarbleMenuAction.OpenSettings, `Up wraps to Settings (${driver.focusedButton()?.action})`);
    session.world.stop();
}

async function checkDesktopQuits(): Promise<void> {
    log("--- a desktop window still quits");
    const session = await startCellsMarble(progressStore([], [])), {driver, platform} = session;
    if (!await driver.titleLoaded()) throw new Error("the title did not load");
    reportWindow(session, WINDOWED, FREELY);
    expect(session.screen().includes(QUIT_HINT), "the title hint names quitting");
    driver.press(Key.Escape);
    expect(platform.quitCount === ONE_QUIT, `Esc on the title quits (${platform.quitCount})`);
}

async function main(): Promise<void> {
    await checkBrowserCells();
    await checkBrowserNeverQuits();
    await checkDesktopQuits();
    finishMarbleTest("marble web fullscreen");
}

void main();
