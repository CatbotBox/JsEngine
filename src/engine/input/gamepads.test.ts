import {describe, expect, test} from "../testing/harness";
import {FOCUS_GAINED, FOCUS_LOST, padAxis, padConnected, padDown, padUp} from "../testing/inputEvents";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {System} from "../core/system";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {createSystems} from "../core/createSystems";
import {Vec, Vec2} from "../math/types/vec";
import {GamepadAxis, GamepadAxisDirection, GamepadStick} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {ANY_PAD, Gamepads} from "./gamepads";
import {GamepadLayout, GamepadLayoutAxis, GamepadLayoutButton, GamepadLayouts} from "./gamepadLayouts";
import {GamepadSettings} from "./gamepadSettings";
import {GAMEPAD_SYSTEMS} from "./gamepadSystems";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";
import {Input} from "./input";
import {inputMapOf} from "./inputMapDefinitions";
import {resolveInputActions} from "./inputActionResolution";
import type {InputEvent} from "./inputEvent";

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
const NOT_STANDARD_MAPPING = false;
const INVERTED = true;
const NOT_INVERTED = false;
const NO_LAYOUTS_RESOURCE = undefined;
const RAW_PAD_ID = "Generic USB Joystick";
const OTHER_RAW_PAD_ID = "Acme Arcade Stick";
const RAW_BUTTON_0 = 0 as GamepadButton;
const RAW_BUTTON_2 = 2 as GamepadButton;
const RAW_BUTTON_3 = 3 as GamepadButton;
const RAW_BUTTON_5 = 5 as GamepadButton;
const RAW_AXIS_0 = 0 as GamepadAxis;
const RAW_AXIS_1 = 1 as GamepadAxis;
const RAW_AXIS_3 = 3 as GamepadAxis;
const PUSHED = 0.75;
const HALF_PUSHED = 0.5;

const connected = padConnected;

function disconnected(pad: number): InputEvent {
    return {type: "gamepadDisconnected", pad};
}

function press(pad: number, button: GamepadButton, value: number = FULL_PRESS): InputEvent {
    return padDown(button, pad, value);
}

function release(pad: number, button: GamepadButton, value: number = NO_PRESS): InputEvent {
    return padUp(button, pad, value);
}

function axis(pad: number, which: GamepadAxis, value: number): InputEvent {
    return padAxis(which, value, pad);
}

class PadFrames {
    public readonly pads = new Gamepads();
    public readonly settings: GamepadSettings;

    public constructor(changes: Partial<GamepadSettings> = {}) {
        this.settings = Object.assign(new GamepadSettings(), changes);
    }

    public next(...events: InputEvent[]): this {
        this.pads.beginFrame(events, this.settings, NO_LAYOUTS_RESOURCE);
        return this;
    }
}

function layoutFrame(pads: Gamepads, layouts: GamepadLayouts, ...events: InputEvent[]): void {
    pads.beginFrame(events, new GamepadSettings(), layouts);
}

function rawConnected(pad: number, id: string = RAW_PAD_ID): InputEvent {
    return padConnected(pad, id, NOT_STANDARD_MAPPING);
}

function layoutButton(button: GamepadButton, raw: number): GamepadLayoutButton {
    const entry = new GamepadLayoutButton();
    entry.button = button;
    entry.raw = raw;
    return entry;
}

function layoutAxis(which: GamepadAxis, raw: number, inverted: boolean): GamepadLayoutAxis {
    const entry = new GamepadLayoutAxis();
    entry.axis = which;
    entry.raw = raw;
    entry.inverted = inverted;
    return entry;
}

function layoutOf(idContains: string, buttons: GamepadLayoutButton[], axes: GamepadLayoutAxis[] = []): GamepadLayout {
    const layout = new GamepadLayout();
    layout.idContains = idContains;
    layout.buttons = buttons;
    layout.axes = axes;
    return layout;
}

function layoutsOf(...layouts: GamepadLayout[]): GamepadLayouts {
    const resource = new GamepadLayouts();
    resource.layouts = layouts;
    return resource;
}

function genericUsbLayouts(): GamepadLayouts {
    return layoutsOf(layoutOf("generic usb", [layoutButton(GamepadButton.South, RAW_BUTTON_2), layoutButton(GamepadButton.East, RAW_BUTTON_5)], [
        layoutAxis(GamepadAxis.LeftY, RAW_AXIS_1, INVERTED),
        layoutAxis(GamepadAxis.LeftX, RAW_AXIS_3, NOT_INVERTED),
    ]));
}

function transitions(pads: Gamepads, pad: number, button: GamepadButton): boolean[] {
    return [pads.buttonPressed(pad, button), pads.buttonHeld(pad, button), pads.buttonReleased(pad, button)];
}

function stick(pads: Gamepads, pad: number, which: GamepadStick): number[] {
    return Array.from(pads.stickInto(Vec2.alloc(), pad, which) as unknown as Float32Array);
}

describe("Gamepads connection", () => {
    test("a connect event marks the slot connected with its id and mapping", () => {
        const frames = new PadFrames(), {pads} = frames;
        const connection = (pad: number) => [pads.connected(pad), pads.idOrUndefined(pad), pads.hasStandardMapping(pad)];
        expect(connection(ANY_PAD)).toEqual([false, undefined, false]);
        frames.next(connected(PAD_0, PAD_ID));
        expect([PAD_0, ANY_PAD, PAD_1, OUT_OF_RANGE_PAD, NEGATIVE_PAD].map(connection)).toEqual([
            [true, PAD_ID, true], [true, undefined, false], [false, undefined, false], [false, undefined, false], [false, undefined, false],
        ]);
    });

    test("events for a slot that is not connected are dropped", () => {
        const frames = new PadFrames(), {pads} = frames;
        frames.next(press(UNCONNECTED_PAD, GamepadButton.South), axis(UNCONNECTED_PAD, GamepadAxis.LeftX, 1));
        expect([pads.buttonHeld(UNCONNECTED_PAD, GamepadButton.South), pads.buttonHeld(ANY_PAD, GamepadButton.South), pads.rawAxis(UNCONNECTED_PAD, GamepadAxis.LeftX)]).toEqual([false, false, 0]);
        frames.next(connected(UNCONNECTED_PAD));
        expect(pads.buttonHeld(UNCONNECTED_PAD, GamepadButton.South)).toBe(false);
    });

    test("disconnecting while held releases for one frame on the pad and ANY_PAD, zeroes its axes and leaves it disconnected", () => {
        const frames = new PadFrames(), {pads} = frames;
        frames.next(connected(PAD_0), press(PAD_0, GamepadButton.East), axis(PAD_0, GamepadAxis.RightX, 1)).next(disconnected(PAD_0));
        expect(transitions(pads, PAD_0, GamepadButton.East)).toEqual([false, false, true]);
        expect(transitions(pads, ANY_PAD, GamepadButton.East)).toEqual([false, false, true]);
        expect([pads.connected(PAD_0), pads.connected(ANY_PAD), pads.rawAxis(PAD_0, GamepadAxis.RightX)]).toEqual([false, false, 0]);
        frames.next();
        expect(transitions(pads, PAD_0, GamepadButton.East)).toEqual([false, false, false]);
        frames.next(press(PAD_0, GamepadButton.East));
        expect(pads.buttonHeld(PAD_0, GamepadButton.East)).toBe(false);
    });

    test("focus gain changes nothing; focus loss releases every button on every pad, zeroes values and axes, and keeps the pads connected", () => {
        const frames = new PadFrames(), {pads} = frames;
        frames.next(connected(PAD_0), connected(PAD_1), press(PAD_0, GamepadButton.North), press(PAD_1, GamepadButton.Start), axis(PAD_1, GamepadAxis.LeftY, 1));
        frames.next(FOCUS_GAINED);
        expect(transitions(pads, PAD_0, GamepadButton.North)).toEqual([false, true, false]);
        frames.next(FOCUS_LOST);
        for (const [pad, button] of [[PAD_0, GamepadButton.North], [PAD_1, GamepadButton.Start], [ANY_PAD, GamepadButton.Start]] as const) {
            expect(transitions(pads, pad, button)).toEqual([false, false, true]);
        }
        expect([pads.buttonValue(PAD_0, GamepadButton.North), pads.rawAxis(PAD_1, GamepadAxis.LeftY)]).toEqual([0, 0]);
        expect([pads.connected(PAD_0), pads.connected(PAD_1)]).toEqual([true, true]);
    });
});

describe("Gamepads buttons", () => {
    test("a press is pressed and held for exactly one frame, then held only; a release is released for one frame", () => {
        const frames = new PadFrames();
        const after = (...events: InputEvent[]) => transitions(frames.next(...events).pads, PAD_0, GamepadButton.South);
        expect(after(connected(PAD_0), press(PAD_0, GamepadButton.South))).toEqual([true, true, false]);
        expect(after()).toEqual([false, true, false]);
        expect(after(release(PAD_0, GamepadButton.South))).toEqual([false, false, true]);
        expect(after()).toEqual([false, false, false]);
        expect(after(press(PAD_0, GamepadButton.South), release(PAD_0, GamepadButton.South))).toEqual([true, false, true]);
        expect(transitions(frames.pads, ANY_PAD, GamepadButton.South)).toEqual([true, false, true]);
    });

    test("a value change with no held change updates the value and makes no transition", () => {
        const frames = new PadFrames({triggerDeadzone: 0}), {pads} = frames;
        frames.next(connected(PAD_0), press(PAD_0, GamepadButton.RightTrigger, HALF_PRESS));
        frames.next(press(PAD_0, GamepadButton.RightTrigger, FULL_PRESS), release(PAD_0, GamepadButton.LeftTrigger, HALF_PRESS));
        expect([transitions(pads, PAD_0, GamepadButton.RightTrigger), pads.buttonValue(PAD_0, GamepadButton.RightTrigger)]).toEqual([[false, true, false], FULL_PRESS]);
        expect([transitions(pads, PAD_0, GamepadButton.LeftTrigger), pads.buttonValue(PAD_0, GamepadButton.LeftTrigger)]).toEqual([[false, false, false], HALF_PRESS]);
    });

    test("out-of-range and negative pads or buttons read false and 0", () => {
        const {pads} = new PadFrames().next(connected(PAD_0), press(PAD_0, GamepadButton.South));
        expect([pads.buttonHeld(OUT_OF_RANGE_PAD, GamepadButton.South), pads.buttonHeld(NEGATIVE_PAD, GamepadButton.South)]).toEqual([false, false]);
        expect([pads.buttonHeld(PAD_0, OUT_OF_RANGE_BUTTON), pads.buttonValue(PAD_0, OUT_OF_RANGE_BUTTON), pads.axis(PAD_0, OUT_OF_RANGE_BUTTON)]).toEqual([false, 0, 0]);
    });
});

describe("Gamepads ANY_PAD", () => {
    test("a second pad pressing a held button is no ANY_PAD press, and releasing one of two holders is no ANY_PAD release", () => {
        const frames = new PadFrames(), {pads} = frames;
        frames.next(connected(PAD_0), connected(PAD_1), press(PAD_0, GamepadButton.South));
        expect(transitions(pads, ANY_PAD, GamepadButton.South)).toEqual([true, true, false]);
        frames.next(press(PAD_1, GamepadButton.South));
        expect(transitions(pads, PAD_1, GamepadButton.South)).toEqual([true, true, false]);
        expect(transitions(pads, ANY_PAD, GamepadButton.South)).toEqual([false, true, false]);
        frames.next(release(PAD_0, GamepadButton.South));
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([false, false, true]);
        expect(transitions(pads, ANY_PAD, GamepadButton.South)).toEqual([false, true, false]);
        frames.next(release(PAD_1, GamepadButton.South));
        expect(transitions(pads, ANY_PAD, GamepadButton.South)).toEqual([false, false, true]);
    });

    test("values, axes and sticks read the pad with the largest magnitude", () => {
        const {pads} = new PadFrames({stickDeadzone: 0, triggerDeadzone: 0}).next(connected(PAD_0), connected(PAD_1),
            press(PAD_0, GamepadButton.LeftTrigger, HALF_PRESS), press(PAD_1, GamepadButton.LeftTrigger, FULL_PRESS),
            axis(PAD_0, GamepadAxis.LeftX, 0.5), axis(PAD_0, GamepadAxis.LeftY, 0.5),
            axis(PAD_1, GamepadAxis.LeftX, -0.75), axis(PAD_1, GamepadAxis.LeftY, 0));
        expect(pads.buttonValue(ANY_PAD, GamepadButton.LeftTrigger)).toBe(FULL_PRESS);
        expect([pads.rawAxis(ANY_PAD, GamepadAxis.LeftX), pads.rawAxis(ANY_PAD, GamepadAxis.LeftY)]).toEqual([-0.75, 0.5]);
        expect([stick(pads, ANY_PAD, GamepadStick.Left), pads.axis(ANY_PAD, GamepadAxis.LeftX)]).toEqual([[-0.75, 0], -0.75]);
    });

    test("directedAxis reads the magnitude in one direction, and takes the strongest pad for each", () => {
        const frames = new PadFrames({stickDeadzone: 0}), {pads} = frames;
        const leftX = (pad: number) => [GamepadAxisDirection.Positive, GamepadAxisDirection.Negative].map(direction => pads.directedAxis(pad, GamepadAxis.LeftX, direction));
        expect(leftX(ANY_PAD)).toEqual([0, 0]);
        frames.next(connected(PAD_0), connected(PAD_1), connected(PAD_2),
            axis(PAD_0, GamepadAxis.LeftX, HALF_PRESS), axis(PAD_1, GamepadAxis.LeftX, -0.75), axis(PAD_2, GamepadAxis.LeftX, 0.25));
        expect([PAD_0, PAD_1, ANY_PAD, UNCONNECTED_PAD].map(leftX)).toEqual([[HALF_PRESS, 0], [0, 0.75], [HALF_PRESS, 0.75], [0, 0]]);
        frames.next(disconnected(PAD_0));
        expect(leftX(ANY_PAD)).toEqual([0.25, 0.75]);
    });
});

describe("Gamepads deadzones", () => {
    test("a stick reads (0, 0) inside its radial deadzone, rescales from 0 past it along its direction and stops at magnitude 1", () => {
        const cases: readonly (readonly [string, readonly number[], number])[] = [
            ["inside", [0.125, -0.125], 0],
            ["just past", [0, 0.3125], (0.3125 - 0.25) / 0.75],
            ["diagonal", [0.5, -0.5], (Math.SQRT1_2 - 0.25) / 0.75],
            ["past the unit circle", [1, 1], 1],
        ];
        for (const [name, [rawX, rawY], magnitude] of cases) {
            const {pads} = new PadFrames({stickDeadzone: 0.25}).next(connected(PAD_0), axis(PAD_0, GamepadAxis.RightX, rawX), axis(PAD_0, GamepadAxis.RightY, rawY));
            const [x, y] = stick(pads, PAD_0, GamepadStick.Right);
            expect([name, pads.axis(PAD_0, GamepadAxis.RightX), pads.axis(PAD_0, GamepadAxis.RightY), pads.rawAxis(PAD_0, GamepadAxis.RightX)]).toEqual([name, x, y, rawX]);
            expect(x).toBeCloseTo(magnitude * rawX / Math.hypot(rawX, rawY), DIGITS);
            expect(y).toBeCloseTo(magnitude * rawY / Math.hypot(rawX, rawY), DIGITS);
        }
    });

    test("the on-screen stick has no deadzone", () => {
        const {pads} = new PadFrames({stickDeadzone: 0.25}).next(connected(TOUCH_CONTROLS_PAD),
            axis(TOUCH_CONTROLS_PAD, GamepadAxis.RightX, 0.0625), axis(TOUCH_CONTROLS_PAD, GamepadAxis.RightY, -0.125));
        for (const pad of [TOUCH_CONTROLS_PAD, ANY_PAD]) {
            const [x, y] = stick(pads, pad, GamepadStick.Right);
            expect(x).toBeCloseTo(0.0625, DIGITS);
            expect(y).toBeCloseTo(-0.125, DIGITS);
        }
    });

    test("a stick at rest or without a pad overwrites the vector it is read into", () => {
        const {pads} = new PadFrames().next(connected(PAD_0));
        for (const pad of [PAD_0, PAD_1, ANY_PAD]) {
            const out = Vec2.alloc(1, 1);
            pads.stickInto(out, pad, GamepadStick.Left);
            expect([pad, Vec.toArray(out)]).toEqual([pad, [0, 0]]);
        }
    });

    test("an axis past the standard sticks gets an axial deadzone, a trigger its own", () => {
        const {pads} = new PadFrames({stickDeadzone: 0.5, triggerDeadzone: 0.5}).next(connected(PAD_0),
            axis(PAD_0, FIRST_NON_STICK_AXIS, -0.75), axis(PAD_0, FIRST_NON_STICK_AXIS + 1, 0.25),
            release(PAD_0, GamepadButton.LeftTrigger, 0.25), press(PAD_0, GamepadButton.RightTrigger, 0.75));
        expect([pads.axis(PAD_0, FIRST_NON_STICK_AXIS), pads.axis(PAD_0, FIRST_NON_STICK_AXIS + 1)]).toEqual([-0.5, 0]);
        expect([pads.buttonValue(PAD_0, GamepadButton.LeftTrigger), pads.buttonValue(PAD_0, GamepadButton.RightTrigger)]).toEqual([0, 0.5]);
    });

    test("settings changes apply from the next frame", () => {
        const frames = new PadFrames().next(connected(PAD_0), axis(PAD_0, GamepadAxis.LeftX, 0.5)), {pads} = frames;
        const before = pads.axis(PAD_0, GamepadAxis.LeftX);
        frames.settings.stickDeadzone = 0.75;
        expect(pads.axis(PAD_0, GamepadAxis.LeftX)).toBe(before);
        frames.next();
        expect([before > 0, pads.axis(PAD_0, GamepadAxis.LeftX)]).toEqual([true, 0]);
    });
});

class GamepadProbeSystem extends System {
    public seenHeld: boolean[] = [];

    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        this.seenHeld.push(this.world.resources.getOrCreate(Gamepads).buttonHeld(ANY_PAD, GamepadButton.South));
    }
}

describe("GamepadInputSystem", () => {
    test("pad events enqueued on Input reach Gamepads in the same tick, before game systems that run before translation", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, GAMEPAD_SYSTEMS);
        const probe = world.getOrCreateSystem(GamepadProbeSystem);
        const root = world.getOrCreateSystem(RootSystemGroup);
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

describe("Gamepads layouts", () => {
    test("a matching layout remaps a non-standard pad's buttons and axes, negating inverted axes, drops the ones it does not list, and keeps its id", () => {
        const pads = new Gamepads();
        const layouts = genericUsbLayouts();
        layoutFrame(pads, layouts, rawConnected(PAD_0), press(PAD_0, RAW_BUTTON_2), press(PAD_0, RAW_BUTTON_5, HALF_PUSHED), axis(PAD_0, RAW_AXIS_1, PUSHED), axis(PAD_0, RAW_AXIS_3, -HALF_PUSHED));
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([true, true, false]);
        expect([pads.buttonHeld(PAD_0, GamepadButton.East), pads.buttonHeld(PAD_0, GamepadButton.West), pads.buttonHeld(ANY_PAD, GamepadButton.South)]).toEqual([true, false, true]);
        expect([pads.buttonValue(PAD_0, GamepadButton.East) > 0, pads.buttonValue(PAD_0, GamepadButton.West)]).toEqual([true, 0]);
        expect([pads.rawAxis(PAD_0, GamepadAxis.LeftY), pads.rawAxis(PAD_0, GamepadAxis.LeftX), pads.rawAxis(PAD_0, GamepadAxis.RightY)]).toEqual([-PUSHED, -HALF_PUSHED, 0]);
        expect(pads.idOrUndefined(PAD_0)).toBe(RAW_PAD_ID);
        layoutFrame(pads, layouts, release(PAD_0, RAW_BUTTON_2), press(PAD_0, RAW_BUTTON_0), press(PAD_0, RAW_BUTTON_3), axis(PAD_0, RAW_AXIS_0, PUSHED));
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([false, false, true]);
        expect([pads.buttonHeld(PAD_0, GamepadButton.North), pads.rawAxis(PAD_0, GamepadAxis.LeftX)]).toEqual([false, -HALF_PUSHED]);
    });

    test("a pad with the standard mapping ignores layouts, even when its id matches", () => {
        const pads = new Gamepads();
        layoutFrame(pads, genericUsbLayouts(), connected(PAD_0, RAW_PAD_ID), press(PAD_0, RAW_BUTTON_2), axis(PAD_0, RAW_AXIS_1, PUSHED));
        expect([pads.buttonHeld(PAD_0, GamepadButton.West), pads.buttonHeld(PAD_0, GamepadButton.South), pads.rawAxis(PAD_0, GamepadAxis.LeftY)]).toEqual([true, false, PUSHED]);
        expect(pads.hasLayout(PAD_0)).toBe(false);
    });

    test("the first layout whose idContains matches wins; an empty one matches nothing", () => {
        const pads = new Gamepads();
        const layouts = layoutsOf(
            layoutOf("", [layoutButton(GamepadButton.North, RAW_BUTTON_2)]),
            layoutOf("Acme", [layoutButton(GamepadButton.North, RAW_BUTTON_2)]),
            layoutOf("GENERIC", [layoutButton(GamepadButton.South, RAW_BUTTON_2)]),
            layoutOf("USB", [layoutButton(GamepadButton.East, RAW_BUTTON_2), layoutButton(GamepadButton.West, RAW_BUTTON_3)]),
        );
        layoutFrame(pads, layouts, rawConnected(PAD_0), press(PAD_0, RAW_BUTTON_2), press(PAD_0, RAW_BUTTON_3));
        expect([GamepadButton.South, GamepadButton.North, GamepadButton.East, GamepadButton.West].map(button => pads.buttonHeld(PAD_0, button))).toEqual([true, false, false, false]);
    });

    test("hasLayout is true only for a connected pad a layout applies to, and false for ANY_PAD", () => {
        const pads = new Gamepads();
        const layouts = genericUsbLayouts();
        layoutFrame(pads, layouts, rawConnected(PAD_0), rawConnected(PAD_1, OTHER_RAW_PAD_ID), connected(PAD_2));
        expect([pads.hasLayout(PAD_0), pads.hasLayout(PAD_1), pads.hasLayout(PAD_2), pads.hasLayout(ANY_PAD), pads.hasLayout(UNCONNECTED_PAD)]).toEqual([true, false, false, false, false]);
        layoutFrame(pads, layouts, disconnected(PAD_0));
        expect(pads.hasLayout(PAD_0)).toBe(false);
    });

    test("replacing the layouts array releases and zeroes connected non-standard pads, then applies the new layouts; editing it in place does not", () => {
        const pads = new Gamepads();
        const layouts = genericUsbLayouts();
        layoutFrame(pads, layouts, rawConnected(PAD_0), connected(PAD_1), press(PAD_0, RAW_BUTTON_2), axis(PAD_0, RAW_AXIS_1, PUSHED), press(PAD_1, GamepadButton.South));
        layouts.layouts.unshift(layoutOf("generic", [layoutButton(GamepadButton.North, RAW_BUTTON_2)]));
        layoutFrame(pads, layouts);
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([false, true, false]);
        layouts.layouts = [layoutOf("generic", [layoutButton(GamepadButton.North, RAW_BUTTON_2)])];
        layoutFrame(pads, layouts);
        expect(transitions(pads, PAD_0, GamepadButton.South)).toEqual([false, false, true]);
        expect(transitions(pads, PAD_1, GamepadButton.South)).toEqual([false, true, false]);
        expect([pads.rawAxis(PAD_0, GamepadAxis.LeftY), pads.connected(PAD_0), pads.hasLayout(PAD_0)]).toEqual([0, true, true]);
        layoutFrame(pads, layouts, press(PAD_0, RAW_BUTTON_2));
        expect([pads.buttonHeld(PAD_0, GamepadButton.North), pads.buttonHeld(PAD_0, GamepadButton.South)]).toEqual([true, false]);
    });

    test("losing the layouts resource re-resolves too: the pad's raw indices pass through again", () => {
        const pads = new Gamepads();
        layoutFrame(pads, genericUsbLayouts(), rawConnected(PAD_0), press(PAD_0, RAW_BUTTON_2));
        pads.beginFrame([], new GamepadSettings(), NO_LAYOUTS_RESOURCE);
        expect([pads.hasLayout(PAD_0), pads.buttonReleased(PAD_0, GamepadButton.South)]).toEqual([false, true]);
        pads.beginFrame([press(PAD_0, RAW_BUTTON_2)], new GamepadSettings(), NO_LAYOUTS_RESOURCE);
        expect(pads.buttonHeld(PAD_0, GamepadButton.West)).toBe(true);
    });

    test("an InputMap action bound to South presses and releases through a layout in a World running GAMEPAD_SYSTEMS", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(inputMapOf({jump: {gamepadButtons: [GamepadButton.South]}}));
        world.resources.insert(genericUsbLayouts());
        createSystems(world, GAMEPAD_SYSTEMS);
        const actions = resolveInputActions(world, {jump: "jump"});
        const root = world.getOrCreateSystem(RootSystemGroup);
        const input = world.resources.get(Input);
        input.enqueue(rawConnected(PAD_0));
        input.enqueue(press(PAD_0, RAW_BUTTON_2));
        root.update();
        expect([input.actionPressed(actions.jump), input.actionHeld(actions.jump)]).toEqual([true, true]);
        input.enqueue(release(PAD_0, RAW_BUTTON_2));
        root.update();
        expect([input.actionHeld(actions.jump), input.actionReleased(actions.jump)]).toEqual([false, true]);
    });
});
