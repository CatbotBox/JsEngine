import {App} from "../../../src/engine/core";
import {GamepadAxis, GamepadButton, Key, TouchControls} from "../../../src/engine/input";
import {DEFAULT_STICK_DEADZONE_FRACTION} from "../../../src/engine/input/gamepadSettings";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {formatHudLines, formatHudText} from "../../../src/engine/ui";
import type {HudValues} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {insertSaveData, tipsSeenStore} from "../../support/tanks/tanksSaves";
import {TanksPhase} from "../../../demo/tanks/generated/config";
import type {HintText, TanksControlHints} from "../../../demo/tanks/generated/config";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";

const FRAMES_PER_SECOND = 60;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const TITLE_FRAMES = 30;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const PHASE_CHANGE_FRAMES = 10;
const MAX_MENU_PRESSES = 6;
const FULL_TILT = 1;
const STICK_DRIFT = DEFAULT_STICK_DEADZONE_FRACTION / 2;
const STICK_PAST_DEADZONE = (DEFAULT_STICK_DEADZONE_FRACTION + FULL_TILT) / 2;
const STICK_AT_REST = 0;
const BOT_KILLS_TO_END = 99;
const MOVE_TIP_LINE = 0;
const LINE_SEPARATOR = "\n";
const SHOWN_LINE_SEPARATOR = " | ";
const UNBOUND_PAD_BUTTON = GamepadButton.RightStick;
const UNBOUND_TOUCH_BUTTON = GamepadButton.North;
const PAUSE_LABEL = "PAUSE";
const UNBOUND_KEY = Key.Z;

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
recorder.warn = () => undefined;
consoleOverride.addConsoleEventListener(recorder);

type HintSide = (hint: HintText) => string;

const KEYS: HintSide = hint => hint.keys;
const PAD: HintSide = hint => hint.pad;
const TOUCH: HintSide = hint => hint.touch;
const SIDES: readonly HintSide[] = [KEYS, PAD, TOUCH];

function hintValues(hints: TanksControlHints, side: HintSide): HudValues {
    return Object.fromEntries((Object.entries(hints) as [string, HintText][]).map(([action, hint]) => [action, side(hint)]));
}

class HintsGame {
    public constructor(public readonly driver: TanksDriver) {
    }

    public get hints(): TanksControlHints {
        return this.driver.config.hud.hints;
    }

    public shows(text: string): boolean {
        return this.driver.screenText().includes(text);
    }

    public titleHintLines(side: HintSide): string[] {
        return formatHudLines(this.driver.config.hud.title.hintLines, hintValues(this.hints, side));
    }

    public titleShows(side: HintSide): boolean {
        const lines = this.titleHintLines(side);
        const otherLines = SIDES.filter(other => other !== side).flatMap(other => this.titleHintLines(other)).filter(line => !lines.includes(line));
        return lines.every(line => this.shows(line)) && !otherLines.some(line => this.shows(line));
    }

    public formatted(format: string, side: HintSide): string {
        return formatHudText(format, hintValues(this.hints, side));
    }

    public async press(input: () => void): Promise<void> {
        input();
        await this.driver.step(SETTLE_FRAMES);
    }

    public async startRunWithPad(): Promise<boolean> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.driver.focusedAction() !== TanksMenuAction.Play; press++) await this.press(() => this.driver.tapPad(GamepadButton.DPadUp));
        this.driver.tapPad(GamepadButton.South);
        const started = await this.driver.runUntil(() => this.driver.state.phase === TanksPhase.Playing && this.driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        return started;
    }
}

async function startGame(store: MemorySaveDataStore): Promise<HintsGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    await insertSaveData(world, store);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const game = new HintsGame(new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)));
    await game.driver.step(TITLE_FRAMES);
    return game;
}

async function checkTitleFollowsDevice(): Promise<void> {
    log("--- the title's hints follow the last device used");
    const game = await startGame(tipsSeenStore()), driver = game.driver;
    expect(game.titleShows(KEYS), `the title starts with key hints ("${game.titleHintLines(KEYS).join(SHOWN_LINE_SEPARATOR)}")`);
    await game.press(() => driver.connectPad());
    expect(game.titleShows(KEYS), "connecting a pad without pressing anything keeps the key hints");
    await game.press(() => driver.tiltStick(GamepadAxis.LeftX, STICK_DRIFT));
    await game.press(() => driver.tiltStick(GamepadAxis.LeftX, STICK_AT_REST));
    expect(game.titleShows(KEYS), `left stick drift of ${STICK_DRIFT} under the ${DEFAULT_STICK_DEADZONE_FRACTION} deadzone keeps the key hints`);
    await game.press(() => driver.tapPad(UNBOUND_PAD_BUTTON));
    expect(game.titleShows(PAD), `a pad button switches the title to pad hints ("${game.titleHintLines(PAD).join(SHOWN_LINE_SEPARATOR)}")`);
    await game.press(() => driver.tap(UNBOUND_KEY));
    expect(game.titleShows(KEYS), "a key press switches back to key hints");
    await game.press(() => driver.tiltStick(GamepadAxis.LeftX, STICK_PAST_DEADZONE));
    await game.press(() => driver.tiltStick(GamepadAxis.LeftX, STICK_AT_REST));
    expect(game.titleShows(PAD), `a stick pushed past the deadzone (${STICK_PAST_DEADZONE}) switches to pad hints`);
    await game.press(() => driver.tap(UNBOUND_KEY));
    await game.press(() => driver.tapTouchControl(UNBOUND_TOUCH_BUTTON));
    expect(game.titleShows(TOUCH), `a touch control switches the title to touch hints ("${game.titleHintLines(TOUCH).join(SHOWN_LINE_SEPARATOR)}")`);
    driver.world.stop();
}

async function checkPlayFollowsDevice(): Promise<void> {
    log("--- the HUD controls row, pause menu and results name the device in use");
    const game = await startGame(tipsSeenStore()), driver = game.driver, hud = driver.config.hud;
    driver.connectPad();
    expect(await game.startRunWithPad(), "the pad starts a run from the title");
    const padControls = game.formatted(hud.controlsFormat, PAD), keyControls = game.formatted(hud.controlsFormat, KEYS);
    expect(game.shows(padControls) && !game.shows(keyControls), `the HUD controls row names the pad ("${padControls}")`);
    await game.press(() => driver.tap(UNBOUND_KEY));
    expect(game.shows(keyControls) && !game.shows(padControls), `a key press turns it back to keys ("${keyControls}")`);
    await game.press(() => driver.tapPad(GamepadButton.Start));
    const padPause = game.formatted(hud.pauseHintFormat, PAD), keyPause = game.formatted(hud.pauseHintFormat, KEYS);
    expect(driver.menuShows(TanksMenuAction.Resume) && game.shows(padPause), `Start pauses and the pause menu names the pad ("${padPause}")`);
    await game.press(() => driver.tap(UNBOUND_KEY));
    expect(game.shows(keyPause) && !game.shows(padPause), `a key press turns the pause hint to keys ("${keyPause}")`);
    await game.press(() => driver.tap(Key.Escape));
    driver.setBotKills(BOT_KILLS_TO_END);
    const over = await driver.runUntil(() => driver.state.phase === TanksPhase.GameOver && driver.menuShows(TanksMenuAction.Retry), PHASE_CHANGE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const keyResults = game.formatted(hud.resultsHintFormat, KEYS), padResults = game.formatted(hud.resultsHintFormat, PAD);
    expect(over && game.shows(keyResults), `GAME OVER names the keys ("${keyResults}")`);
    await game.press(() => driver.tapPad(UNBOUND_PAD_BUTTON));
    expect(game.shows(padResults) && !game.shows(keyResults), `and a pad button turns it to the pad ("${padResults}")`);
    driver.world.stop();
}

async function checkTouchPause(): Promise<void> {
    log("--- the touch PAUSE button pauses and resumes, and FIRE confirms the pause menu");
    const game = await startGame(tipsSeenStore()), driver = game.driver, hud = driver.config.hud;
    const pauseButton = driver.world.resources.get(TouchControls).buttons.find(button => button.button === GamepadButton.Start);
    expect(pauseButton?.label === PAUSE_LABEL, `the touch controls carry Start labelled ${PAUSE_LABEL} (${JSON.stringify(pauseButton)})`);
    driver.tap(Key.Enter);
    const started = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    driver.connectTouchControls();
    await game.press(() => driver.tapTouchControl(UNBOUND_TOUCH_BUTTON));
    const touchControls = game.formatted(hud.controlsFormat, TOUCH);
    expect(started && game.shows(touchControls), `a touch turns the HUD controls row to touch ("${touchControls}")`);
    await game.press(() => driver.tapTouchControl(GamepadButton.Start));
    const touchPause = game.formatted(hud.pauseHintFormat, TOUCH);
    expect(driver.state.paused && driver.menuShows(TanksMenuAction.Resume) && game.shows(touchPause), `the touch PAUSE button opens the pause menu and its hint names touch ("${touchPause}")`);
    await game.press(() => driver.tapTouchControl(GamepadButton.Start));
    expect(!driver.state.paused && !driver.menuShows(TanksMenuAction.Resume), "the touch PAUSE button again resumes");
    await game.press(() => driver.tapTouchControl(GamepadButton.Start));
    const pausedAgain = driver.state.paused && driver.focusedAction() === TanksMenuAction.Resume;
    await game.press(() => driver.tapTouchControl(GamepadButton.South));
    expect(pausedAgain && !driver.state.paused && !driver.menuShows(TanksMenuAction.Resume), "the touch FIRE button confirms the focused RESUME");
    driver.world.stop();
}

async function checkTipsFollowDevice(): Promise<void> {
    log("--- the first-run tips name the device in use");
    const game = await startGame(new MemorySaveDataStore()), driver = game.driver, tips = driver.config.tips;
    driver.connectPad();
    driver.tap(Key.Enter);
    const shown = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && game.shows(tips.heading), MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const keyDismiss = game.formatted(tips.dismissHint, KEYS), padDismiss = game.formatted(tips.dismissHint, PAD);
    const keyMove = game.formatted(tips.lines[MOVE_TIP_LINE], KEYS), padMove = game.formatted(tips.lines[MOVE_TIP_LINE], PAD);
    expect(shown && game.shows(keyDismiss) && game.shows(keyMove), `after Enter the tips name keys ("${keyDismiss}", "${keyMove}")`);
    await game.press(() => driver.tiltStick(GamepadAxis.LeftX, STICK_PAST_DEADZONE));
    expect(game.shows(padDismiss) && game.shows(padMove) && game.shows(tips.heading), `a stick push switches them to the pad without dismissing ("${padDismiss}", "${padMove}")`);
    driver.world.stop();
}

async function main(): Promise<void> {
    await checkTitleFollowsDevice();
    await checkPlayFollowsDevice();
    await checkTouchPause();
    await checkTipsFollowDevice();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks hints integration failures`);
        process.exit(1);
    }
    log("tanks hints integration test OK");
    process.exit(0);
}

void main();
