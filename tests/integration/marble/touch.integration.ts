import {readFileSync} from "fs";
import {join} from "path";
import {GamepadAxis, GamepadButton, InputDevice, lastInputDeviceOf, PointerKind, TOUCH_CONTROLS_PAD, TouchControls, TouchGyroDirection, TouchGyroStick} from "../../../src/engine/input";
import {MarblePhase} from "../../../demo/marble/generated/resources";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const FULL_PUSH_FORWARD = -1;
const STICK_AT_REST = 0;
const NO_TIME_MS = 0;
const TILT_FRAMES = 30;
const TILT_TOLERANCE_RAD = 1e-6;
const TERMINAL_MAIN = join(__dirname, "..", "..", "..", "demo", "marble", "generated", "main.terminal.ts");
const TOUCH_WORD = /touch/i;
const BESIDE_BUTTONS = 1;

function checkLayout(session: MarbleSession): void {
    log("--- the touch controls layout: a tilt stick, the phone's tilt, pause and restart");
    const controls = session.world.resources.tryGet(TouchControls);
    const buttons = controls?.buttons.map(button => button.button) ?? [];
    expect(controls !== undefined && controls.leftStick && !controls.rightStick && controls.gyroStick === TouchGyroStick.Left,
        "the world has touch controls with a left stick and the phone's tilt driving that stick");
    expect(controls !== undefined && controls.gyroXDirection === TouchGyroDirection.Normal && controls.gyroYDirection === TouchGyroDirection.Normal && controls.gyroFullTiltDegrees > controls.gyroDeadzoneDegrees,
        `the tilt maps phone tilt onto board tilt the same way round (${controls?.gyroDeadzoneDegrees} to ${controls?.gyroFullTiltDegrees} degrees)`);
    expect(buttons.includes(GamepadButton.Start) && buttons.includes(GamepadButton.North), "the touch buttons are pause (Start) and restart (North)");
    const layout = session.hostCommands.touchLayouts[session.hostCommands.touchLayouts.length - 1];
    expect(layout !== undefined && layout.leftStick && layout.gyro.stick === TouchGyroStick.Left && layout.buttons.length === buttons.length,
        `the layout reaches the page host with the gyro stick (${session.hostCommands.touchLayouts.length} layouts sent)`);
    expect(!TOUCH_WORD.test(readFileSync(TERMINAL_MAIN, "utf8")), "the terminal build has no touch controls");
}

async function checkTouchPlay(session: MarbleSession): Promise<void> {
    log("--- a level played with touch: tap a level, tilt with the stick, pause, restart and the results");
    const {driver} = session, config = driver.config;
    expect(await driver.titleLoaded(), "the game opens on the title");
    driver.connectTouchControls();
    expect(driver.click(driver.button(MarbleMenuAction.OpenLevels), PointerKind.Touch) && driver.titlePage() === TitlePage.Levels, "tapping Levels opens the Levels page");
    expect(driver.click(driver.button(MarbleMenuAction.CloseLevels), PointerKind.Touch) && driver.titlePage() === TitlePage.Front, "tapping Back returns to the front page");
    expect(driver.click(driver.button(MarbleMenuAction.OpenLevels), PointerKind.Touch), "tapping Levels opens the Levels page again");
    expect(driver.click(driver.button(MarbleMenuAction.StartLevel, FIRST_LEVEL), PointerKind.Touch) && await driver.levelLoaded(), "tapping the first level's row starts it");
    expect(lastInputDeviceOf(session.world) === InputDevice.Touch, "the tap makes touch the last used device");
    driver.tiltStick(GamepadAxis.LeftY, FULL_PUSH_FORWARD, TOUCH_CONTROLS_PAD);
    driver.step(TILT_FRAMES);
    expect(Math.abs(driver.state.tiltForwardRad - config.maxTiltRad) < TILT_TOLERANCE_RAD, `the touch stick pushed forward tilts the board fully forward (${driver.state.tiltForwardRad.toFixed(3)} rad)`);
    driver.tiltStick(GamepadAxis.LeftY, STICK_AT_REST, TOUCH_CONTROLS_PAD);
    driver.tapPad(GamepadButton.North, TOUCH_CONTROLS_PAD);
    expect(driver.state.phase === MarblePhase.Loading && await driver.levelLoaded() && driver.state.elapsedMs === NO_TIME_MS, "the RESTART button restarts the level");
    driver.tapPad(GamepadButton.Start, TOUCH_CONTROLS_PAD);
    driver.settleMenu();
    expect(driver.state.paused, "the PAUSE button pauses");
    driver.touchAt(BESIDE_BUTTONS, BESIDE_BUTTONS);
    expect(driver.state.paused, "a tap beside the buttons doesn't press the focused Resume");
    expect(driver.click(driver.button(MarbleMenuAction.Resume), PointerKind.Touch) && !driver.state.paused, "tapping Resume resumes");
    expect(playFirstRoll(driver) && driver.won, "the level is won");
    driver.release();
    driver.awaitResults();
    expect(driver.click(driver.button(MarbleMenuAction.NextLevel), PointerKind.Touch) && await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "tapping Next level on the results starts the next level");
    driver.tapPad(GamepadButton.Start, TOUCH_CONTROLS_PAD);
    driver.settleMenu();
    expect(driver.click(driver.button(MarbleMenuAction.LevelSelect), PointerKind.Touch) && await driver.titleLoaded() && driver.titlePage() === TitlePage.Levels, "tapping Level select on the pause menu returns to the Levels page");
    expect(driver.click(driver.button(MarbleMenuAction.CloseLevels), PointerKind.Touch) && driver.titlePage() === TitlePage.Front, "tapping Back returns to the front page");
    expect(driver.click(driver.button(MarbleMenuAction.Play), PointerKind.Touch) && await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "tapping Continue plays the level just left");
}

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([], []));
    session.driver.step();
    checkLayout(session);
    await checkTouchPlay(session);
    session.world.stop();
    finishMarbleTest("marble touch");
}

void main();
