import {GamepadAxis, GamepadButton, Input, InputDevice, lastInputDeviceOf, PointerKind, TOUCH_CONTROLS_PAD} from "../../../src/engine/input";
import {settingValueOf} from "../../../src/engine/gameSettings";
import {UiFocus} from "../../../src/engine/ui";
import {installTouchControlsOverlay} from "../../../src/hosts/web/touchControlsOverlay";
import {FakeDomTarget} from "../../../src/hosts/web/testing/fakeDomTarget";
import {FakePage} from "../../../src/hosts/web/testing/fakeTouchPage";
import {TOUCH_CONTROLS_CLASSES} from "../../../src/hosts/web/touchControlsStyle";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const COARSE = true;
const LEVEL_PHONE = {beta: 0, gamma: 0};
const LEANS = [{beta: 30, gamma: 0}, {beta: -30, gamma: 0}, {beta: 0, gamma: 30}, {beta: 0, gamma: -30}];
const LEANED_FORWARD = {beta: -30, gamma: 0};
const FRAMES_PER_LEAN = 45;
const COMMAND_FRAMES = 2;
const STEADY_BOARD_RAD = 1e-3;
const SETTINGS_FIELDS = ["musicVolumePercent", "effectsVolumePercent", "tiltSensitivityPercent", "invertTiltForward", "showGhost"];

interface Phone {
    lean(reading: {readonly beta: number, readonly gamma: number}, frames?: number): void;
    readonly tiltEvents: GamepadAxis[];
    hasClass(className: string): boolean;
}

function phoneSteering(session: MarbleSession): Phone {
    const {driver} = session, page = new FakePage(COARSE), tiltEvents: GamepadAxis[] = [];
    page.sensor = {};
    const overlay = installTouchControlsOverlay(page, {
        enqueue: event => {
            if (event.type === "gamepadAxis") tiltEvents.push(event.axis);
            session.world.resources.getOrCreate(Input).enqueue(event);
        },
    });
    overlay.applyLayout(session.hostCommands.touchLayouts[session.hostCommands.touchLayouts.length - 1]);
    let played = session.hostCommands.touchCommands.findLastIndex(command => command.kind === "showLayout") + 1;
    const lean = (reading: {readonly beta: number, readonly gamma: number}, frames = FRAMES_PER_LEAN) => {
        for (const command of session.hostCommands.touchCommands.slice(played)) overlay.play(command);
        played = session.hostCommands.touchCommands.length;
        (page.view as FakeDomTarget).dispatch("deviceorientation", reading);
        driver.step(frames);
    };
    lean(LEVEL_PHONE);
    return {lean, tiltEvents, hasClass: className => page.shownWithClass(TOUCH_CONTROLS_CLASSES.root)[0].classes.has(className)};
}

function focusedAndSettings(session: MarbleSession): string {
    const focused = session.world.resources.getOrCreate(UiFocus).focused;
    return JSON.stringify([focused, session.driver.state.paused, session.driver.titlePage(), SETTINGS_FIELDS.map(field => settingValueOf(session.world, field))]);
}

function leanEveryWay(session: MarbleSession, phone: Phone, where: string): void {
    const before = focusedAndSettings(session);
    for (const reading of LEANS) {
        phone.lean(reading);
        expect(focusedAndSettings(session) === before, `leaning ${JSON.stringify(reading)} in ${where} changes nothing`);
    }
    phone.lean(LEVEL_PHONE);
}

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([], []));
    session.driver.step();
    const {driver} = session;
    expect(await driver.titleLoaded(), "the game opens on the title");
    driver.connectTouchControls();
    driver.step(COMMAND_FRAMES);
    const phone = phoneSteering(session);

    expect(phone.hasClass(TOUCH_CONTROLS_CLASSES.concealed), "the title menu shows no touch controls");
    log("--- the title menu and its settings while the phone steers");
    leanEveryWay(session, phone, "the title menu");
    expect(phone.tiltEvents.includes(GamepadAxis.TiltY) && !phone.tiltEvents.includes(GamepadAxis.LeftY), "the phone reports tilt, not the stick");
    expect(lastInputDeviceOf(session.world) === InputDevice.Touch, "leaning counts as touch, so hints keep their touch texts");
    expect(driver.click(driver.button(MarbleMenuAction.OpenSettings), PointerKind.Touch), "tapping Settings opens them");
    driver.settleMenu();
    leanEveryWay(session, phone, "the settings menu");
    expect(driver.click(driver.button(MarbleMenuAction.CloseSettings), PointerKind.Touch), "tapping Back closes them");
    driver.settleMenu();

    log("--- a level: leaning steers, the pause menu stays put, and resuming takes a new neutral");
    expect(driver.click(driver.button(MarbleMenuAction.OpenLevels), PointerKind.Touch), "tapping Levels opens the Levels page");
    expect(driver.click(driver.button(MarbleMenuAction.StartLevel, FIRST_LEVEL), PointerKind.Touch) && await driver.levelLoaded(), "tapping the first level starts it");
    driver.step(FRAMES_PER_LEAN);
    phone.lean(LEVEL_PHONE);
    phone.lean(LEANED_FORWARD);
    expect(!phone.hasClass(TOUCH_CONTROLS_CLASSES.concealed) && phone.hasClass(TOUCH_CONTROLS_CLASSES.tiltSteering), "a level shows the pause button and no stick");
    expect(Math.abs(driver.state.tiltForwardRad) > STEADY_BOARD_RAD, `leaning the phone tilts the board (${driver.state.tiltForwardRad.toFixed(3)} rad)`);
    phone.lean(LEVEL_PHONE);
    driver.tapPad(GamepadButton.Start, TOUCH_CONTROLS_PAD);
    driver.settleMenu();
    expect(driver.state.paused, "Start pauses");
    leanEveryWay(session, phone, "the pause menu");
    expect(phone.hasClass(TOUCH_CONTROLS_CLASSES.concealed), "the pause menu shows no touch controls");
    phone.lean(LEANED_FORWARD);
    expect(driver.click(driver.button(MarbleMenuAction.Resume), PointerKind.Touch) && !driver.state.paused, "tapping Resume resumes");
    driver.step(COMMAND_FRAMES);
    phone.lean(LEANED_FORWARD);
    expect(Math.abs(driver.state.tiltForwardRad) < STEADY_BOARD_RAD, `the lean held at Resume is the new neutral, so the board stays level (${driver.state.tiltForwardRad.toFixed(3)} rad)`);
    phone.lean(LEVEL_PHONE);
    expect(Math.abs(driver.state.tiltForwardRad) > STEADY_BOARD_RAD, "leaning away from the new neutral steers again");
    session.world.stop();
    finishMarbleTest("marble tilt");
}

void main();
