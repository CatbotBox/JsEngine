import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {System} from "../core/system";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {createSystems} from "../core/createSystems";
import {Vec2} from "../math/types/vec";
import {GamepadAxis, GamepadAxisDirection, GamepadStick} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {GamepadInputSystem} from "./gamepadInputSystem";
import {ANY_PAD, Gamepads} from "./gamepads";
import {GamepadSettings} from "./gamepadSettings";
import {GAMEPAD_SYSTEMS} from "./gamepadSystems";
import {Input} from "./input";
import type {
    GamepadAxisEvent,
    GamepadButtonEvent,
    GamepadConnectedEvent,
    GamepadDisconnectedEvent,
    InputEvent,
} from "./inputEvent";

const PRESSED = true;
const NOT_PRESSED = false;
const STANDARD_MAPPING = true;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const HALF_PRESS = 0.5;
const PAD_0 = 0;
const PAD_1 = 1;
const PAD_2 = 2;
const UNCONNECTED_PAD = 5;
const PAD_ID = "Xbox Wireless Controller (STANDARD GAMEPAD)";
const FIRST_NON_STICK_AXIS: number = 4;
const OUT_OF_RANGE_BUTTON: number = 200;
const OUT_OF_RANGE_PAD = 99;
const NEGATIVE_PAD = -7;
const DIGITS = 5;

function connected(pad: number, id: string = PAD_ID): GamepadConnectedEvent {
    return {type: "gamepadConnected", pad, id, standardMapping: STANDARD_MAPPING};
}

function disconnected(pad: number): GamepadDisconnectedEvent {
    return {type: "gamepadDisconnected", pad};
}

function press(pad: number, button: GamepadButton, value: number = FULL_PRESS): GamepadButtonEvent {
    return {type: "gamepadButton", pad, button, pressed: PRESSED, value};
}

function release(pad: number, button: GamepadButton, value: number = NO_PRESS): GamepadButtonEvent {
    return {type: "gamepadButton", pad, button, pressed: NOT_PRESSED, value};
}

function axis(pad: number, which: GamepadAxis, value: number): GamepadAxisEvent {
    return {type: "gamepadAxis", pad, axis: which, value};
}

function frame(pads: Gamepads, settings: GamepadSettings, ...events: InputEvent[]): void {
    pads.beginFrame(events, settings);
}

function transitions(pads: Gamepads, pad: number, button: GamepadButton): boolean[] {
    return [pads.buttonPressed(pad, button), pads.buttonHeld(pad, button), pads.buttonReleased(pad, button)];
}

function stick(pads: Gamepads, pad: number, which: GamepadStick): number[] {
    return Array.from(pads.stickInto(Vec2.alloc(), pad, which) as unknown as Float32Array);
}

describe("Gamepads connection", () => {
    test("a connect event marks the slot connected with its id and mapping", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        expect([pads.connected(PAD_0), pads.connected(ANY_PAD)]).toEqual([false, false]);
        frame(pads, settings, connected(PAD_0));
        expect([pads.connected(PAD_0), pads.idOrUndefined(PAD_0), pads.hasStandardMapping(PAD_0)]).toEqual([true, PAD_ID, true]);
        expect([pads.connected(ANY_PAD), pads.idOrUndefined(ANY_PAD), pads.hasStandardMapping(ANY_PAD)]).toEqual([true, undefined, false]);
        expect([pads.connected(PAD_1), pads.idOrUndefined(PAD_1)]).toEqual([false, undefined]);
    });

    test("events for a slot that is not connected are dropped", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, press(UNCONNECTED_PAD, GamepadButton.South), axis(UNCONNECTED_PAD, GamepadAxis.LeftX, 1));
        expect([pads.buttonHeld(UNCONNECTED_PAD, GamepadButton.South), pads.buttonHeld(ANY_PAD, GamepadButton.South)]).toEqual([false, false]);
        expect(pads.rawAxis(UNCONNECTED_PAD, GamepadAxis.LeftX)).toBe(0);
        frame(pads, settings, connected(UNCONNECTED_PAD));
        expect(pads.buttonHeld(UNCONNECTED_PAD, GamepadButton.South)).toBe(false);
    });

    test("disconnecting while held releases for one frame on the pad and ANY_PAD, zeroes its axes and leaves it disconnected", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), press(PAD_0, GamepadButton.East), axis(PAD_0, GamepadAxis.RightX, 1));
        frame(pads, settings, disconnected(PAD_0));
        expect(transitions(pads, PAD_0, GamepadButton.East)).toEqual([false, false, true]);
        expect(transitions(pads, ANY_PAD, GamepadButton.East)).toEqual([false, false, true]);
        expect([pads.connected(PAD_0), pads.connected(ANY_PAD), pads.rawAxis(PAD_0, GamepadAxis.RightX)]).toEqual([false, false, 0]);
        frame(pads, settings);
        expect(transitions(pads, PAD_0, GamepadButton.East)).toEqual([false, false, false]);
        frame(pads, settings, press(PAD_0, GamepadButton.East));
        expect(pads.buttonHeld(PAD_0, GamepadButton.East)).toBe(false);
    });

    test("focus loss releases every button on every pad, zeroes values and axes, and keeps the pads connected", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), connected(PAD_1), press(PAD_0, GamepadButton.North), press(PAD_1, GamepadButton.Start), axis(PAD_1, GamepadAxis.LeftY, 1));
        frame(pads, settings, {type: "focus", focused: false});
        expect(transitions(pads, PAD_0, GamepadButton.North)).toEqual([false, false, true]);
        expect(transitions(pads, PAD_1, GamepadButton.Start)).toEqual([false, false, true]);
        expect(transitions(pads, ANY_PAD, GamepadButton.Start)).toEqual([false, false, true]);
        expect([pads.buttonValue(PAD_0, GamepadButton.North), pads.rawAxis(PAD_1, GamepadAxis.LeftY)]).toEqual([0, 0]);
        expect([pads.connected(PAD_0), pads.connected(PAD_1)]).toEqual([true, true]);
    });

    test("focus gain changes nothing", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), press(PAD_0, GamepadButton.North));
        frame(pads, settings, {type: "focus", focused: true});
        expect(transitions(pads, PAD_0, GamepadButton.North)).toEqual([false, true, false]);
    });
});

describe("Gamepads buttons", () => {
    test("a press is pressed and held for exactly one frame, then held only; a release is released for one frame", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), press(PAD_0, GamepadButton.South));
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([true, true, false]);
        frame(pads, settings);
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([false, true, false]);
        frame(pads, settings, release(PAD_0, GamepadButton.South));
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([false, false, true]);
        frame(pads, settings);
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([false, false, false]);
    });

    test("a press and release in one frame is pressed and released but not held", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), press(PAD_0, GamepadButton.West), release(PAD_0, GamepadButton.West));
        expect(transitions(pads, PAD_0, GamepadButton.West)).toEqual([true, false, true]);
        expect(transitions(pads, ANY_PAD, GamepadButton.West)).toEqual([true, false, true]);
    });

    test("a value change with no held change updates the value and makes no transition", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.triggerDeadzone = 0;
        frame(pads, settings, connected(PAD_0), press(PAD_0, GamepadButton.RightTrigger, HALF_PRESS));
        frame(pads, settings, press(PAD_0, GamepadButton.RightTrigger, FULL_PRESS));
        expect(transitions(pads, PAD_0, GamepadButton.RightTrigger)).toEqual([false, true, false]);
        expect(pads.buttonValue(PAD_0, GamepadButton.RightTrigger)).toBe(FULL_PRESS);
        frame(pads, settings, release(PAD_0, GamepadButton.LeftTrigger, HALF_PRESS));
        expect(transitions(pads, PAD_0, GamepadButton.LeftTrigger)).toEqual([false, false, false]);
        expect(pads.buttonValue(PAD_0, GamepadButton.LeftTrigger)).toBe(HALF_PRESS);
    });

    test("out-of-range and negative pads or buttons read false and 0", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), press(PAD_0, GamepadButton.South));
        expect([pads.buttonHeld(OUT_OF_RANGE_PAD, GamepadButton.South), pads.buttonHeld(NEGATIVE_PAD, GamepadButton.South)]).toEqual([false, false]);
        expect([pads.buttonHeld(PAD_0, OUT_OF_RANGE_BUTTON), pads.buttonValue(PAD_0, OUT_OF_RANGE_BUTTON), pads.axis(PAD_0, OUT_OF_RANGE_BUTTON)]).toEqual([false, 0, 0]);
        expect([pads.connected(NEGATIVE_PAD), pads.idOrUndefined(OUT_OF_RANGE_PAD)]).toEqual([false, undefined]);
    });
});

describe("Gamepads ANY_PAD", () => {
    test("holds every button any connected pad holds", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), connected(PAD_2), press(PAD_2, GamepadButton.DPadUp));
        expect(transitions(pads, ANY_PAD, GamepadButton.DPadUp)).toEqual([true, true, false]);
        expect(pads.buttonHeld(PAD_0, GamepadButton.DPadUp)).toBe(false);
    });

    test("a second pad pressing a held button is no ANY_PAD press, and releasing one of two holders is no ANY_PAD release", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), connected(PAD_1), press(PAD_0, GamepadButton.South));
        frame(pads, settings, press(PAD_1, GamepadButton.South));
        expect(transitions(pads, PAD_1, GamepadButton.South)).toEqual([true, true, false]);
        expect(transitions(pads, ANY_PAD, GamepadButton.South)).toEqual([false, true, false]);
        frame(pads, settings, release(PAD_0, GamepadButton.South));
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([false, false, true]);
        expect(transitions(pads, ANY_PAD, GamepadButton.South)).toEqual([false, true, false]);
        frame(pads, settings, release(PAD_1, GamepadButton.South));
        expect(transitions(pads, ANY_PAD, GamepadButton.South)).toEqual([false, false, true]);
    });

    test("button value is the largest over the pads", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.triggerDeadzone = 0;
        frame(pads, settings, connected(PAD_0), connected(PAD_1), press(PAD_0, GamepadButton.LeftTrigger, HALF_PRESS), press(PAD_1, GamepadButton.LeftTrigger, FULL_PRESS));
        expect(pads.buttonValue(ANY_PAD, GamepadButton.LeftTrigger)).toBe(FULL_PRESS);
    });

    test("axes and sticks read the pad with the largest magnitude", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.stickDeadzone = 0;
        frame(pads, settings, connected(PAD_0), connected(PAD_1),
            axis(PAD_0, GamepadAxis.LeftX, 0.5), axis(PAD_0, GamepadAxis.LeftY, 0.5),
            axis(PAD_1, GamepadAxis.LeftX, -0.75), axis(PAD_1, GamepadAxis.LeftY, 0));
        expect(pads.rawAxis(ANY_PAD, GamepadAxis.LeftX)).toBe(-0.75);
        expect(pads.rawAxis(ANY_PAD, GamepadAxis.LeftY)).toBe(0.5);
        expect(stick(pads, ANY_PAD, GamepadStick.Left)).toEqual([-0.75, 0]);
        expect(pads.axis(ANY_PAD, GamepadAxis.LeftX)).toBe(-0.75);
    });
});

describe("Gamepads deadzones", () => {
    test("a stick inside the radial deadzone reads (0, 0)", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), axis(PAD_0, GamepadAxis.LeftX, 0.125), axis(PAD_0, GamepadAxis.LeftY, -0.125));
        expect(stick(pads, PAD_0, GamepadStick.Left)).toEqual([0, 0]);
        expect([pads.axis(PAD_0, GamepadAxis.LeftX), pads.rawAxis(PAD_0, GamepadAxis.LeftX)]).toEqual([0, 0.125]);
    });

    test("a full stick reads magnitude 1, also past the unit circle", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), axis(PAD_0, GamepadAxis.RightX, 1), axis(PAD_0, GamepadAxis.RightY, 1));
        const [x, y] = stick(pads, PAD_0, GamepadStick.Right);
        expect(Math.hypot(x, y)).toBeCloseTo(1, DIGITS);
        expect(x).toBeCloseTo(y, DIGITS);
    });

    test("just past the deadzone rescales from 0 along the stick's direction", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.stickDeadzone = 0.25;
        frame(pads, settings, connected(PAD_0), axis(PAD_0, GamepadAxis.LeftX, 0), axis(PAD_0, GamepadAxis.LeftY, 0.3125));
        const [x, y] = stick(pads, PAD_0, GamepadStick.Left);
        expect(x).toBe(0);
        expect(y).toBeCloseTo((0.3125 - 0.25) / (1 - 0.25), DIGITS);
        expect(pads.axis(PAD_0, GamepadAxis.LeftY)).toBe(y);
    });

    test("axis for a stick axis matches stickInto's component", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), axis(PAD_0, GamepadAxis.LeftX, 0.5), axis(PAD_0, GamepadAxis.LeftY, -0.5));
        const [x, y] = stick(pads, PAD_0, GamepadStick.Left);
        expect([pads.axis(PAD_0, GamepadAxis.LeftX), pads.axis(PAD_0, GamepadAxis.LeftY)]).toEqual([x, y]);
        expect(x).toBeGreaterThan(0);
        expect(y).toBeLessThan(0);
    });

    test("an axis past the standard sticks gets an axial deadzone", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.stickDeadzone = 0.5;
        frame(pads, settings, connected(PAD_0), axis(PAD_0, FIRST_NON_STICK_AXIS, -0.75), axis(PAD_0, FIRST_NON_STICK_AXIS + 1, 0.25));
        expect([pads.axis(PAD_0, FIRST_NON_STICK_AXIS), pads.axis(PAD_0, FIRST_NON_STICK_AXIS + 1)]).toEqual([-0.5, 0]);
    });

    test("trigger values below the trigger deadzone read 0 and rescale above it", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.triggerDeadzone = 0.5;
        frame(pads, settings, connected(PAD_0), release(PAD_0, GamepadButton.LeftTrigger, 0.25), press(PAD_0, GamepadButton.RightTrigger, 0.75));
        expect([pads.buttonValue(PAD_0, GamepadButton.LeftTrigger), pads.buttonValue(PAD_0, GamepadButton.RightTrigger)]).toEqual([0, 0.5]);
    });

    test("settings changes apply from the next frame", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        frame(pads, settings, connected(PAD_0), axis(PAD_0, GamepadAxis.LeftX, 0.5));
        const before = pads.axis(PAD_0, GamepadAxis.LeftX);
        settings.stickDeadzone = 0.75;
        expect(pads.axis(PAD_0, GamepadAxis.LeftX)).toBe(before);
        frame(pads, settings);
        expect([before > 0, pads.axis(PAD_0, GamepadAxis.LeftX)]).toEqual([true, 0]);
    });
});

describe("Gamepads.directedAxis", () => {
    test("reads the axis's magnitude in the given direction and 0 the other way", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.stickDeadzone = 0;
        frame(pads, settings, connected(PAD_0), axis(PAD_0, GamepadAxis.LeftX, HALF_PRESS), axis(PAD_0, GamepadAxis.RightY, -FULL_PRESS));
        expect([pads.directedAxis(PAD_0, GamepadAxis.LeftX, GamepadAxisDirection.Positive), pads.directedAxis(PAD_0, GamepadAxis.LeftX, GamepadAxisDirection.Negative)]).toEqual([HALF_PRESS, 0]);
        expect([pads.directedAxis(PAD_0, GamepadAxis.RightY, GamepadAxisDirection.Positive), pads.directedAxis(PAD_0, GamepadAxis.RightY, GamepadAxisDirection.Negative)]).toEqual([0, FULL_PRESS]);
        expect(pads.directedAxis(PAD_1, GamepadAxis.LeftX, GamepadAxisDirection.Positive)).toBe(0);
    });

    test("applies the stick deadzone and rescales past it", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.stickDeadzone = 0.25;
        frame(pads, settings, connected(PAD_0), axis(PAD_0, GamepadAxis.LeftY, -0.125), axis(PAD_0, GamepadAxis.RightX, 0.625));
        expect(pads.directedAxis(PAD_0, GamepadAxis.LeftY, GamepadAxisDirection.Negative)).toBe(0);
        expect(pads.directedAxis(PAD_0, GamepadAxis.RightX, GamepadAxisDirection.Positive)).toBeCloseTo((0.625 - 0.25) / (1 - 0.25), DIGITS);
    });

    test("ANY_PAD takes the strongest pad in that direction, so opposite deflections on two pads each count", () => {
        const pads = new Gamepads();
        const settings = new GamepadSettings();
        settings.stickDeadzone = 0;
        frame(pads, settings, connected(PAD_0), connected(PAD_1), connected(PAD_2),
            axis(PAD_0, GamepadAxis.LeftX, HALF_PRESS), axis(PAD_1, GamepadAxis.LeftX, -0.75), axis(PAD_2, GamepadAxis.LeftX, 0.25));
        expect(pads.directedAxis(ANY_PAD, GamepadAxis.LeftX, GamepadAxisDirection.Positive)).toBe(HALF_PRESS);
        expect(pads.directedAxis(ANY_PAD, GamepadAxis.LeftX, GamepadAxisDirection.Negative)).toBe(0.75);
        frame(pads, settings, disconnected(PAD_0));
        expect(pads.directedAxis(ANY_PAD, GamepadAxis.LeftX, GamepadAxisDirection.Positive)).toBe(0.25);
        expect(new Gamepads().directedAxis(ANY_PAD, GamepadAxis.LeftX, GamepadAxisDirection.Positive)).toBe(0);
    });
});

class GamepadProbeSystem extends System {
    public seenHeld: boolean[] = [];

    override priority(): number {
        return 0;
    }

    onUpdate(): void {
        this.seenHeld.push(this.world.resources.getOrCreate(Gamepads).buttonHeld(ANY_PAD, GamepadButton.South));
    }
}

describe("GamepadInputSystem", () => {
    test("pad events enqueued on Input reach Gamepads in the same tick, before a game system at priority 0", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, GAMEPAD_SYSTEMS);
        const probe = world.getOrCreateSystem(GamepadProbeSystem);
        const root = world.getOrCreateSystem(RootSystemGroup);
        const order = root.systems.map(system => system.constructor);
        expect(order.indexOf(GamepadInputSystem)).toBeLessThan(order.indexOf(GamepadProbeSystem));

        const input = world.resources.getOrCreate(Input);
        input.enqueue(connected(PAD_0));
        input.enqueue(press(PAD_0, GamepadButton.South));
        root.update();
        input.enqueue(release(PAD_0, GamepadButton.South));
        root.update();
        expect(probe.seenHeld).toEqual([true, false]);
    });

    test("reads GamepadSettings when the world has it", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, GAMEPAD_SYSTEMS);
        const root = world.getOrCreateSystem(RootSystemGroup);
        const settings = world.resources.getOrCreate(GamepadSettings);
        settings.triggerDeadzone = 0.5;
        const input = world.resources.getOrCreate(Input);
        input.enqueue(connected(PAD_0));
        input.enqueue(press(PAD_0, GamepadButton.LeftTrigger, 0.75));
        root.update();
        expect(world.resources.getOrCreate(Gamepads).buttonValue(PAD_0, GamepadButton.LeftTrigger)).toBe(0.5);
    });
});
