import {GamepadAxis, GamepadButton, GamepadSettings, InputDevice, lastInputDeviceOf} from "../../../src/engine/input";
import {MarbleMedal} from "../../../demo/marble/generated/resources";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {SteerInput} from "../../support/marble/driver";
import type {MarbleDriver} from "../../support/marble/driver";
import {LANES_INTO_THE_LEFT_RAIL, playFirstRoll, playLanes} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, record, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const FIRST_ROLL_TIME_MS = 20000;
const NO_FALLS = 0;
const STEADY_FRAMES = 40;
const FULL_PUSH = 1;
const HALF_PUSH = 0.5;
const SMALL_PUSH = 0.25;
const STICK_AT_REST = 0;
const FULL_DEFLECTION = 1;
const HALF = 0.5;
const ABOUT_HALF_TOLERANCE = 0.1;
const TILT_TOLERANCE_RAD = 1e-6;
const NO_RUMBLES = 0;
const BUMP_SOUND = "bump.wav";
const MAGNITUDE_TOLERANCE = 1e-9;

function deadzonedPush(session: MarbleSession, push: number): number {
    const deadzone = session.world.resources.get(GamepadSettings).stickDeadzone;
    return (push - deadzone) / (FULL_DEFLECTION - deadzone);
}

function steadyForwardTilt(driver: MarbleDriver, push: number): number {
    driver.holdStick(STICK_AT_REST, -push);
    driver.step(STEADY_FRAMES);
    const tilt = driver.state.tiltForwardRad;
    driver.holdStick(STICK_AT_REST, STICK_AT_REST);
    driver.step(STEADY_FRAMES);
    return tilt;
}

async function checkPadPlaythrough(session: MarbleSession): Promise<void> {
    log("--- the first two levels played with a pad only");
    const {driver} = session;
    expect(await driver.titleLoaded(), "the game opens on the title");
    driver.connectPad();
    expect(driver.focusedButton()?.action === MarbleMenuAction.Play, "the title focuses Play");
    driver.tapPad(GamepadButton.DPadDown);
    expect(driver.focusedButton()?.action === MarbleMenuAction.OpenLevels, "D-pad down moves the focus to Levels");
    driver.tapPad(GamepadButton.South);
    driver.step();
    expect(driver.titlePage() === TitlePage.Levels && driver.focusedButton()?.levelIndex === LANES_LEVEL, "A opens the Levels page on the highest unlocked level");
    driver.tapPad(GamepadButton.DPadUp);
    expect(driver.focusedButton()?.levelIndex === FIRST_LEVEL, "D-pad up moves the focus to the first level");
    driver.tiltStick(GamepadAxis.LeftY, FULL_PUSH);
    driver.tiltStick(GamepadAxis.LeftY, STICK_AT_REST);
    expect(driver.focusedButton()?.levelIndex === LANES_LEVEL, "pushing the stick down moves the focus to the next level");
    driver.tapPad(GamepadButton.DPadUp);
    driver.tapPad(GamepadButton.South);
    expect(await driver.levelLoaded() && driver.state.levelIndex === FIRST_LEVEL, "A on the first level starts it");
    driver.steerInput = SteerInput.PadStick;
    expect(playFirstRoll(driver) && driver.won, `the stick rolls the marble to the first goal (${driver.state.elapsedMs.toFixed(0)} ms, ${driver.state.falls} falls)`);
    driver.release();
    driver.awaitResults();
    expect(lastInputDeviceOf(session.world) === InputDevice.Gamepad && driver.focusedButton()?.action === MarbleMenuAction.NextLevel, "the results focus Next level and the pad stays the last device");
    driver.tapPad(GamepadButton.South);
    expect(await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "A on Next level starts the lanes");
    driver.tapPad(GamepadButton.Start);
    driver.settleMenu();
    driver.tapPad(GamepadButton.DPadDown);
    expect(driver.state.paused && driver.focusedButton()?.action === MarbleMenuAction.RestartLevel, "Start pauses and the D-pad moves through the pause menu");
    driver.tapPad(GamepadButton.East);
    expect(!driver.state.paused, "B resumes");
    expect(playLanes(driver) && driver.won, `the stick rides the lanes platform to the goal (${driver.state.elapsedMs.toFixed(0)} ms, ${driver.state.falls} falls)`);
    driver.release();
    driver.awaitResults();
}

async function checkProportionalTilt(session: MarbleSession): Promise<void> {
    log("--- the stick tilts the board in proportion, the D-pad tilts it fully");
    const {driver} = session, maxTilt = driver.config.maxTiltRad;
    driver.tapPad(GamepadButton.North);
    expect(await driver.levelLoaded(), "Y on the results restarts the lanes");
    const full = steadyForwardTilt(driver, FULL_PUSH), half = steadyForwardTilt(driver, HALF_PUSH), small = steadyForwardTilt(driver, SMALL_PUSH);
    expect(Math.abs(full - maxTilt) < TILT_TOLERANCE_RAD, `a full push tilts the board fully (${full.toFixed(3)} of ${maxTilt} rad)`);
    expect(Math.abs(half / maxTilt - HALF) < ABOUT_HALF_TOLERANCE && Math.abs(half - maxTilt * deadzonedPush(session, HALF_PUSH)) < TILT_TOLERANCE_RAD,
        `a half push gives about half the tilt (${(half / maxTilt).toFixed(2)} of full)`);
    expect(small > STICK_AT_REST && small < half && Math.abs(small - maxTilt * deadzonedPush(session, SMALL_PUSH)) < TILT_TOLERANCE_RAD,
        `a small push gives a small tilt, not a full one (${(small / maxTilt).toFixed(2)} of full)`);
    driver.pressPad(GamepadButton.DPadUp);
    driver.step(STEADY_FRAMES);
    const dPad = driver.state.tiltForwardRad;
    driver.releasePad(GamepadButton.DPadUp);
    expect(Math.abs(dPad - maxTilt) < TILT_TOLERANCE_RAD, `holding D-pad up tilts the board fully forward (${dPad.toFixed(3)} rad)`);
}

async function checkRumble(session: MarbleSession): Promise<void> {
    log("--- a hard wall bump and a fall rumble the pad");
    const {driver, hostCommands} = session, config = driver.config;
    driver.tapPad(GamepadButton.North);
    expect(await driver.levelLoaded(), "the lanes restart");
    const rumblesBefore = hostCommands.rumbles.length, bumpsBefore = hostCommands.playsOf(BUMP_SOUND).length;
    driver.follow(LANES_INTO_THE_LEFT_RAIL, () => hostCommands.playsOf(BUMP_SOUND).length > bumpsBefore);
    driver.release();
    const bump = hostCommands.rumbles[rumblesBefore], bumpRumble = config.bumpRumble.rumble;
    expect(bump !== undefined && bump.durationMs === bumpRumble.durationMs && bump.strongMagnitude > NO_RUMBLES && bump.strongMagnitude <= bumpRumble.strongMagnitude + MAGNITUDE_TOLERANCE
        && bump.weakMagnitude <= bumpRumble.weakMagnitude + MAGNITUDE_TOLERANCE, `rolling hard into the rail rumbles within the bump config (${JSON.stringify(bump)})`);
    const fallsBefore = driver.state.falls, rumblesBeforeFall = hostCommands.rumbles.length;
    driver.dropMarble();
    driver.step();
    const fall = hostCommands.rumbles[rumblesBeforeFall], fallRumble = config.fallRumble;
    expect(driver.state.falls === fallsBefore + 1 && fall !== undefined && fall.durationMs === fallRumble.durationMs && fall.strongMagnitude === fallRumble.strongMagnitude && fall.weakMagnitude === fallRumble.weakMagnitude,
        `a fall rumbles with the fall config (${JSON.stringify(fall)})`);
}

async function checkNoRumbleWithoutPad(): Promise<void> {
    log("--- without a pad nothing rumbles");
    const session = await startCellsMarble(progressStore([], []));
    const {driver, hostCommands} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts with keys");
    driver.dropMarble();
    driver.step();
    expect(driver.state.falls > NO_FALLS && hostCommands.rumbles.length === NO_RUMBLES, `a fall with no pad connected sends no rumble (${hostCommands.rumbles.length})`);
    session.world.stop();
}

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([record("first-roll", FIRST_ROLL_TIME_MS, NO_FALLS, MarbleMedal.None)], ["lanes"]));
    await checkPadPlaythrough(session);
    await checkProportionalTilt(session);
    await checkRumble(session);
    session.world.stop();
    await checkNoRumbleWithoutPad();
    finishMarbleTest("marble gamepad");
}

void main();
