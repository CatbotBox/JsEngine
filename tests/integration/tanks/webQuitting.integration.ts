import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {HostCommands} from "../../../src/engine/hostCommands";
import {GamepadButton, Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import type {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TanksPhase} from "../../../demo/tanks/generated/config";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {centerOf, menuButtonOf, movePointer, pressPointer, releasePointer} from "../../support/tanks/menuPointer";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TerminalScreen} from "../../support/terminalScreen";

const TERMINAL_SIZE = {columns: 80, rows: 24};
const UNKNOWN_FRAMES = 10;
const SETTLE_FRAMES = 5;
const MAX_SCENE_FRAMES = 120;
const MENU_FRAMES = 6;
const MAX_MENU_BUTTONS = 12;
const WINDOWED = false;
const SWITCHABLE = true;
const NO_QUITS = 0;
const ONE_QUIT = 1;
const NOT_FOUND = -1;
const QUIT_ROW = "QUIT";
const QUIT_GAME_ROW = "QUIT GAME";
const QUIT_TO_TITLE_ROW = "QUIT TO TITLE";
const BACK_HINT = "Esc back";
const SELECT_HINT = "Enter select";
const CTRL = {...NO_MODIFIERS, ctrl: true};
const ACTION_SEPARATOR = ",";
const BACK_PRESSES = 2;
const NO_FRAMES = 0;
const LINE_BREAK = "\n";

const HostKind = {
    Browser: "browser",
    Desktop: "desktop",
    Terminal: "terminal",
} as const;

const ComparedMenu = {
    Title: "title",
    Pause: "pause",
} as const;

type ComparedMenu = typeof ComparedMenu[keyof typeof ComparedMenu];

type HostKind = typeof HostKind[keyof typeof HostKind];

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

async function startGame(host: HostKind): Promise<Game> {
    const platform = projectPlatform(), terminal = new MemoryTerminal(TERMINAL_SIZE);
    const world = new App({platform}).createDebugWorld();
    if (host !== HostKind.Terminal) world.resources.getOrCreate(HostCommands).player = new MemoryHostCommandPlayer();
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    return {world, platform, driver: new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows))};
}

async function reportHost({world, driver}: Game, host: HostKind): Promise<void> {
    world.resources.getOrCreate(Input).enqueue({type: "windowState", fullscreen: WINDOWED, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction: host === HostKind.Browser});
    await driver.step(SETTLE_FRAMES);
}

async function startReportedGame(host: HostKind): Promise<Game> {
    const game = await startGame(host);
    await game.driver.step(SETTLE_FRAMES);
    await reportHost(game, host);
    return game;
}

async function framesShowing({driver}: Game, text: string, frames: number): Promise<number> {
    let shown = 0;
    for (let frame = 0; frame < frames; frame++) {
        await driver.step();
        if (driver.screenText().includes(text)) shown++;
    }
    return shown;
}

async function tap({driver}: Game, key: Key, modifiers = NO_MODIFIERS): Promise<void> {
    driver.tap(key, modifiers);
    await driver.step(SETTLE_FRAMES);
}

async function tapPad({driver}: Game, button: GamepadButton): Promise<void> {
    driver.tapPad(button);
    await driver.step(SETTLE_FRAMES);
}

async function focusOrder(game: Game, key: Key): Promise<string> {
    const first = game.driver.focusedAction(), order: (TanksMenuAction | undefined)[] = [first];
    for (let press = 0; press < MAX_MENU_BUTTONS; press++) {
        await tap(game, key);
        const focused = game.driver.focusedAction();
        if (focused === first) break;
        order.push(focused);
    }
    return order.join();
}

function blankRowsBelow({driver}: Game, text: string): number {
    const rows = driver.screenText().split(LINE_BREAK), from = rows.findIndex(row => row.includes(text));
    if (from === NOT_FOUND) return NOT_FOUND;
    let blank = 0;
    while (rows[from + blank + 1]?.replace(/[^A-Za-z]/g, "") === "") blank++;
    return blank;
}

async function play(game: Game): Promise<void> {
    await tap(game, Key.Enter);
    const playing = await game.driver.runUntil(() => game.driver.state.phase === TanksPhase.Playing && game.driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    if (!playing) throw new Error("the first stage did not start");
    await game.driver.step(SETTLE_FRAMES);
}

interface MenuShape {
    readonly down: string;
    readonly up: string;
    readonly blankRowsBelow: number;
}

function withoutQuitGame(order: string): string {
    return order.split(ACTION_SEPARATOR).filter(action => action !== TanksMenuAction.QuitGame).join();
}

async function desktopMenuShape(menu: ComparedMenu): Promise<MenuShape> {
    const game = await startReportedGame(HostKind.Desktop);
    if (menu === ComparedMenu.Pause) {
        await play(game);
        await tap(game, Key.Escape);
    }
    const blank = blankRowsBelow(game, menu === ComparedMenu.Pause ? QUIT_GAME_ROW : QUIT_ROW);
    const down = await focusOrder(game, Key.Down), up = await focusOrder(game, Key.Up);
    game.world.stop();
    return {down: withoutQuitGame(down), up: withoutQuitGame(up), blankRowsBelow: blank};
}

async function checkBrowserTitle(): Promise<void> {
    log("--- the title in a browser offers no way to quit");
    const desktop = await desktopMenuShape(ComparedMenu.Title);
    const game = await startGame(HostKind.Browser), {driver, platform} = game;
    const shownBefore = await framesShowing(game, QUIT_ROW, UNKNOWN_FRAMES);
    expect(driver.screenText().includes("SETTINGS") && shownBefore === NO_FRAMES, `QUIT shows on none of the first ${UNKNOWN_FRAMES} frames, before the page reports its window (${shownBefore})`);
    await tap(game, Key.Escape);
    await tap(game, Key.C, CTRL);
    expect(platform.quitCount === NO_QUITS && driver.focusedAction() === TanksMenuAction.Play, "Esc and Ctrl+C before the report quit nothing and leave PLAY focused");
    await reportHost(game, HostKind.Browser);
    const text = driver.screenText();
    expect(!text.includes(QUIT_ROW) && !text.includes(BACK_HINT) && text.includes(SELECT_HINT), "after it there is no QUIT and no Esc hint");
    expect(blankRowsBelow(game, "SETTINGS") === desktop.blankRowsBelow, "SETTINGS takes QUIT's place at the end of the menu, with no gap");
    for (let press = 0; press < BACK_PRESSES; press++) await tap(game, Key.Escape);
    driver.connectPad();
    for (let press = 0; press < BACK_PRESSES; press++) await tapPad(game, GamepadButton.East);
    await tap(game, Key.C, CTRL);
    expect(platform.quitCount === NO_QUITS && driver.focusedAction() === TanksMenuAction.Play && driver.state.phase === TanksPhase.Title, "Esc twice, pad East twice and Ctrl+C do nothing");
    const down = await focusOrder(game, Key.Down), up = await focusOrder(game, Key.Up);
    expect(down === desktop.down && up === desktop.up, `Down and Up wrap through the other buttons (${down})`);
    game.world.stop();
}

async function checkBrowserPause(): Promise<void> {
    log("--- the pause menu in a browser keeps QUIT TO TITLE and leaves out QUIT GAME");
    const desktop = await desktopMenuShape(ComparedMenu.Pause);
    const game = await startReportedGame(HostKind.Browser), {driver, platform, world} = game;
    await play(game);
    await tap(game, Key.C, CTRL);
    expect(platform.quitCount === NO_QUITS && driver.state.phase === TanksPhase.Playing, "Ctrl+C during play does nothing");
    driver.tap(Key.Escape);
    const shown = await framesShowing(game, QUIT_GAME_ROW, MENU_FRAMES);
    expect(driver.state.paused && shown === NO_FRAMES && driver.screenText().includes(QUIT_TO_TITLE_ROW), `QUIT GAME shows on no frame as the menu opens (${shown})`);
    expect(blankRowsBelow(game, QUIT_TO_TITLE_ROW) === desktop.blankRowsBelow, "QUIT TO TITLE ends the menu, with no gap");
    const down = await focusOrder(game, Key.Down), up = await focusOrder(game, Key.Up);
    expect(down === desktop.down && up === desktop.up, `Down and Up wrap through the other buttons (${down})`);
    const point = centerOf(world, menuButtonOf(world, TanksMenuAction.QuitToTitle));
    movePointer(world, point);
    await driver.step();
    pressPointer(world, point);
    await driver.step();
    releasePointer(world, point);
    const back = await driver.runUntil(() => driver.state.phase === TanksPhase.Title && driver.screenText().includes("SETTINGS"), MAX_SCENE_FRAMES);
    const flashed = await framesShowing(game, QUIT_ROW, SETTLE_FRAMES);
    expect(back && platform.quitCount === NO_QUITS && flashed === NO_FRAMES, "a click on QUIT TO TITLE goes back to a title without QUIT");
    await tap(game, Key.Escape);
    expect(platform.quitCount === NO_QUITS, "Esc still does nothing there");
    game.world.stop();
}

async function checkQuittingHost(host: HostKind): Promise<void> {
    log(`--- a ${host} still quits`);
    const game = await startGame(host), {driver, platform} = game;
    await driver.step(SETTLE_FRAMES);
    if (host !== HostKind.Terminal) await reportHost(game, host);
    const text = driver.screenText();
    expect(text.includes(QUIT_ROW) && text.includes(BACK_HINT), "the title shows QUIT and the Esc hint");
    await play(game);
    driver.tap(Key.Escape);
    await driver.step(MENU_FRAMES);
    expect(driver.screenText().includes(QUIT_GAME_ROW), "the pause menu shows QUIT GAME");
    await tap(game, Key.Up);
    expect(driver.focusedAction() === TanksMenuAction.QuitGame && platform.quitCount === NO_QUITS, "Up wraps to it");
    await tap(game, Key.Enter);
    expect(platform.quitCount === ONE_QUIT, `and Enter quits (${platform.quitCount})`);
    const title = await startGame(host);
    await title.driver.step(SETTLE_FRAMES);
    if (host !== HostKind.Terminal) await reportHost(title, host);
    await tap(title, Key.Escape);
    const focused = title.driver.focusedAction() === TanksMenuAction.QuitGame;
    await tap(title, Key.Escape);
    expect(focused && title.platform.quitCount === ONE_QUIT, "Esc on the title focuses QUIT, and Esc again quits");
}

async function main(): Promise<void> {
    await checkBrowserTitle();
    await checkBrowserPause();
    await checkQuittingHost(HostKind.Desktop);
    await checkQuittingHost(HostKind.Terminal);
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks web quitting integration failures`);
        process.exit(1);
    }
    log("tanks web quitting integration test OK");
    process.exit(0);
}

void main();
