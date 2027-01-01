import {App} from "../../../src/engine/core";
import {GamepadAxis, GamepadButton, Key, PointerKind, TouchControls} from "../../../src/engine/input";
import {DEFAULT_STICK_DEADZONE_FRACTION} from "../../../src/engine/input/gamepadSettings";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {formatHudText} from "../../../src/engine/ui";
import type {HudValues} from "../../../src/engine/ui";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {menuButtonOf} from "../../support/tanks/menuPointer";
import {centerOf, pressPointer, releasePointer} from "../../support/uiPointer";
import type {ScreenPoint} from "../../support/uiPointer";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {insertSaveData, tipsSeenStore} from "../../support/tanks/tanksSaves";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {TANKS_HINTS} from "../../support/tanks/controlHints";
import {TanksPhase} from "../../../demo/tanks/generated/resources";
import type {HintText, TanksControlHints} from "../../../demo/tanks/generated/resources";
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
const LINE_BREAK = "\n";
const TIPS_HEADING = "H O W   T O   P L A Y";
const SHOWN_LINE_SEPARATOR = " | ";
const UNBOUND_PAD_BUTTON = GamepadButton.RightStick;
const UNBOUND_TOUCH_BUTTON = GamepadButton.North;
const PAUSE_LABEL = "PAUSE";
const UNBOUND_KEY = Key.Z;
const BESIDE_BUTTONS: ScreenPoint = {x: 1, y: 1};

recordConsole();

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
        return side(TANKS_HINTS.title).split(LINE_BREAK);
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

    public async tapAt(point: ScreenPoint): Promise<void> {
        await this.press(() => pressPointer(this.driver.world, point, PointerKind.Touch));
        await this.press(() => releasePointer(this.driver.world, point, PointerKind.Touch));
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
    const padPause = TANKS_HINTS.pause.pad, keyPause = TANKS_HINTS.pause.keys;
    expect(driver.menuShows(TanksMenuAction.Resume) && game.shows(padPause), `Start pauses and the pause menu names the pad ("${padPause}")`);
    await game.press(() => driver.tap(UNBOUND_KEY));
    expect(game.shows(keyPause) && !game.shows(padPause), `a key press turns the pause hint to keys ("${keyPause}")`);
    await game.press(() => driver.tap(Key.Escape));
    driver.setBotKills(BOT_KILLS_TO_END);
    const over = await driver.runUntil(() => driver.state.phase === TanksPhase.GameOver && driver.menuShows(TanksMenuAction.Retry), PHASE_CHANGE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const keyResults = TANKS_HINTS.results.keys, padResults = TANKS_HINTS.results.pad;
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
    const touchPause = TANKS_HINTS.pause.touch;
    expect(driver.state.paused && driver.menuShows(TanksMenuAction.Resume) && game.shows(touchPause), `the touch PAUSE button opens the pause menu and its hint names touch ("${touchPause}")`);
    await game.press(() => driver.tapTouchControl(GamepadButton.Start));
    expect(!driver.state.paused && !driver.menuShows(TanksMenuAction.Resume), "the touch PAUSE button again resumes");
    await game.press(() => driver.tapTouchControl(GamepadButton.Start));
    const pausedAgain = driver.state.paused && driver.focusedAction() === TanksMenuAction.Resume;
    await game.press(() => driver.tapTouchControl(GamepadButton.South));
    expect(pausedAgain && !driver.state.paused && !driver.menuShows(TanksMenuAction.Resume), "the touch FIRE button confirms the focused RESUME");
    await game.press(() => driver.tapTouchControl(GamepadButton.Start));
    await game.tapAt(BESIDE_BUTTONS);
    expect(driver.state.paused && driver.focusedAction() === TanksMenuAction.Resume, "a tap beside the buttons doesn't press the focused RESUME");
    await game.tapAt(centerOf(driver.world, menuButtonOf(driver.world, TanksMenuAction.Resume)));
    expect(!driver.state.paused && !driver.menuShows(TanksMenuAction.Resume), "a tap on RESUME resumes");
    driver.world.stop();
}

async function checkTipsFollowDevice(): Promise<void> {
    log("--- the first-run tips name the device in use");
    const game = await startGame(new MemorySaveDataStore()), driver = game.driver;
    driver.connectPad();
    driver.tap(Key.Enter);
    const shown = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && game.shows(TIPS_HEADING), MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const keyDismiss = TANKS_HINTS.tipsDismiss.keys, padDismiss = TANKS_HINTS.tipsDismiss.pad;
    const keyMove = TANKS_HINTS.tips.keys.split(LINE_BREAK)[MOVE_TIP_LINE], padMove = TANKS_HINTS.tips.pad.split(LINE_BREAK)[MOVE_TIP_LINE];
    expect(shown && game.shows(keyDismiss) && game.shows(keyMove), `after Enter the tips name keys ("${keyDismiss}", "${keyMove}")`);
    await game.press(() => driver.tiltStick(GamepadAxis.LeftX, STICK_PAST_DEADZONE));
    expect(game.shows(padDismiss) && game.shows(padMove) && game.shows(TIPS_HEADING), `a stick push switches them to the pad without dismissing ("${padDismiss}", "${padMove}")`);
    await game.tapAt(BESIDE_BUTTONS);
    expect(!game.shows(TIPS_HEADING) && !driver.state.paused, "the tips have no button, so a tap anywhere starts the stage");
    driver.world.stop();
}

async function main(): Promise<void> {
    await checkTitleFollowsDevice();
    await checkPlayFollowsDevice();
    await checkTouchPause();
    await checkTipsFollowDevice();
    finishTest("tanks hints integration test");
}

void main();
