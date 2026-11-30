import {describe, expect, test} from "../../engine/testing/harness";
import {GamepadAxis} from "../../engine/input/gamepadAxis";
import {GamepadButton} from "../../engine/input/gamepadButton";
import {CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT, GAMEPAD_SLOT_LIMIT, isInputEvent} from "../../engine/input/inputEvent";
import type {InputEvent} from "../../engine/input/inputEvent";
import type {DomListenerOptions} from "./domInput";
import {GAMEPAD_PAGE_FEATURE, installGamepadInput} from "./gamepadInput";
import type {GamepadInputTarget, GamepadPageDocument, GamepadSource, GamepadWindow} from "./gamepadInput";

const STANDARD_BUTTON_COUNT = 17;
const STANDARD_AXIS_COUNT = 4;
const FIRST_PAD = 0;
const SECOND_PAD = 1;
const PAD_ID = "Xbox Wireless Controller (STANDARD GAMEPAD)";
const OTHER_PAD_ID = "DualSense Wireless Controller (STANDARD GAMEPAD)";
const RAW_PAD_ID = "Generic USB Joystick";
const STANDARD_MAPPING = "standard";
const NO_MAPPING = "";
const FOCUSED = true;
const UNFOCUSED = false;
const PAST_EPSILON = 0.05;
const WITHIN_EPSILON = 0.005;

interface FakeButton {
    pressed: boolean;
    value: number;
}

interface FakePad extends GamepadSource {
    index: number;
    id: string;
    mapping: string;
    connected: boolean;
    readonly buttons: FakeButton[];
    readonly axes: number[];
}

function fakePad(id = PAD_ID, mapping = STANDARD_MAPPING, buttonCount = STANDARD_BUTTON_COUNT, axisCount = STANDARD_AXIS_COUNT): FakePad {
    const buttons: FakeButton[] = [];
    for (let i = 0; i < buttonCount; i++) buttons.push({pressed: false, value: 0});
    return {index: 0, id, mapping, connected: true, buttons, axes: new Array<number>(axisCount).fill(0)};
}

function press(pad: FakePad, button: number, value = 1): void {
    pad.buttons[button].pressed = true;
    pad.buttons[button].value = value;
}

function release(pad: FakePad, button: number): void {
    pad.buttons[button].pressed = false;
    pad.buttons[button].value = 0;
}

class FakeWindow implements GamepadWindow {
    public gamepads: (GamepadSource | null)[] = [];
    public polls = 0;
    public readonly cancelled: number[] = [];
    public readonly navigator = {
        getGamepads: (): readonly (GamepadSource | null)[] => {
            this.polls++;
            return this.gamepads;
        },
    };
    private readonly frames = new Map<number, () => void>();
    private nextHandle = 1;

    public requestAnimationFrame(callback: () => void): number {
        const handle = this.nextHandle++;
        this.frames.set(handle, callback);
        return handle;
    }

    public cancelAnimationFrame(handle: number): void {
        this.cancelled.push(handle);
        this.frames.delete(handle);
    }

    public pendingFrames(): number[] {
        return [...this.frames.keys()];
    }

    public flushFrame(): void {
        const callbacks = [...this.frames.values()];
        this.frames.clear();
        for (const callback of callbacks) callback();
    }
}

interface Registration {
    readonly type: string;
    readonly listener: (event: never) => void;
    readonly options?: DomListenerOptions;
}

class FakeTarget implements GamepadInputTarget {
    public readonly registrations: Registration[] = [];
    public readonly descendants = new Set<unknown>();

    public addEventListener(type: string, listener: (event: never) => void, options?: DomListenerOptions): void {
        this.registrations.push({type, listener, options});
    }

    public removeEventListener(type: string, listener: (event: never) => void, options?: DomListenerOptions): void {
        const index = this.registrations.findIndex(registration =>
            registration.type === type && registration.listener === listener && registration.options?.capture === options?.capture);
        if (index >= 0) this.registrations.splice(index, 1);
    }

    public contains(other: unknown): boolean {
        return other === this || this.descendants.has(other);
    }

    public dispatch(type: string, event: object): void {
        for (const registration of [...this.registrations]) {
            if (registration.type === type) (registration.listener as (event: object) => void)(event);
        }
    }
}

function validatingSink(events: InputEvent[]): {enqueue(event: InputEvent): void} {
    return {
        enqueue: event => {
            if (!isInputEvent(event)) throw new Error(`invalid input event ${JSON.stringify(event)}`);
            events.push(event);
        },
    };
}

function installed(focused = FOCUSED): {target: FakeTarget, gamepadWindow: FakeWindow, events: InputEvent[], uninstall: () => void} {
    const target = new FakeTarget();
    const gamepadWindow = new FakeWindow();
    const events: InputEvent[] = [];
    const uninstall = installGamepadInput(target, {sink: validatingSink(events), windowOf: () => gamepadWindow, focused});
    return {target, gamepadWindow, events, uninstall};
}

function connectedAndPolled(pad: FakePad = fakePad()): {target: FakeTarget, gamepadWindow: FakeWindow, events: InputEvent[], pad: FakePad} {
    const setup = installed();
    setup.gamepadWindow.gamepads = [pad];
    setup.gamepadWindow.flushFrame();
    setup.events.length = 0;
    return {...setup, pad};
}

describe("installGamepadInput polling", () => {
    test("nothing is scheduled or polled until the target is focused", () => {
        const {target, gamepadWindow, events} = installed(UNFOCUSED);
        gamepadWindow.gamepads = [fakePad()];
        expect(gamepadWindow.pendingFrames()).toEqual([]);
        gamepadWindow.flushFrame();
        expect(gamepadWindow.polls).toBe(0);
        target.dispatch("focusin", {});
        expect(gamepadWindow.pendingFrames().length).toBe(1);
        gamepadWindow.flushFrame();
        expect(gamepadWindow.polls).toBe(1);
        expect(events.map(event => event.type)).toEqual(["gamepadConnected"]);
    });

    test("a focused install polls once every animation frame", () => {
        const {gamepadWindow} = installed();
        gamepadWindow.flushFrame();
        gamepadWindow.flushFrame();
        gamepadWindow.flushFrame();
        expect(gamepadWindow.polls).toBe(3);
        expect(gamepadWindow.pendingFrames().length).toBe(1);
    });

    test("a quiet poll sends nothing and schedules the next frame", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        pad.axes[GamepadAxis.LeftX] = 0.5;
        gamepadWindow.flushFrame();
        events.length = 0;
        gamepadWindow.flushFrame();
        expect(events).toEqual([]);
        expect(gamepadWindow.pendingFrames().length).toBe(1);
    });

    test("frames are scheduled on the window windowOf names at scheduling time", () => {
        const target = new FakeTarget();
        const first = new FakeWindow();
        const second = new FakeWindow();
        let current = first;
        installGamepadInput(target, {sink: validatingSink([]), windowOf: () => current, focused: FOCUSED});
        current = second;
        first.flushFrame();
        expect(first.polls).toBe(1);
        expect(second.pendingFrames().length).toBe(1);
        second.flushFrame();
        expect(second.polls).toBe(1);
    });
});

describe("installGamepadInput connection", () => {
    test("a new pad sends gamepadConnected, then its pressed buttons and deflected axes in the same poll", () => {
        const {gamepadWindow, events} = installed();
        const pad = fakePad();
        press(pad, GamepadButton.East);
        press(pad, GamepadButton.RightTrigger, 0.25);
        pad.axes[GamepadAxis.LeftY] = -0.75;
        gamepadWindow.gamepads = [null, pad];
        gamepadWindow.flushFrame();
        expect(events).toEqual([
            {type: "gamepadConnected", pad: SECOND_PAD, id: PAD_ID, standardMapping: true},
            {type: "gamepadButton", pad: SECOND_PAD, button: GamepadButton.East, pressed: true, value: 1},
            {type: "gamepadButton", pad: SECOND_PAD, button: GamepadButton.RightTrigger, pressed: true, value: 0.25},
            {type: "gamepadAxis", pad: SECOND_PAD, axis: GamepadAxis.LeftY, value: -0.75},
        ]);
    });

    test("standardMapping is true only for the standard mapping", () => {
        const {gamepadWindow, events} = installed();
        gamepadWindow.gamepads = [fakePad(RAW_PAD_ID, NO_MAPPING)];
        gamepadWindow.flushFrame();
        expect(events).toEqual([{type: "gamepadConnected", pad: FIRST_PAD, id: RAW_PAD_ID, standardMapping: false}]);
    });

    test("an id change in the same slot is a reconnect that re-sends what the new pad holds", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.flushFrame();
        events.length = 0;
        const other = fakePad(OTHER_PAD_ID);
        press(other, GamepadButton.South);
        gamepadWindow.gamepads = [other];
        gamepadWindow.flushFrame();
        expect(events).toEqual([
            {type: "gamepadConnected", pad: FIRST_PAD, id: OTHER_PAD_ID, standardMapping: true},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: true, value: 1},
        ]);
    });

    test("a null slot sends gamepadDisconnected once, without button releases", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.flushFrame();
        events.length = 0;
        gamepadWindow.gamepads = [null];
        gamepadWindow.flushFrame();
        gamepadWindow.flushFrame();
        expect(events).toEqual([{type: "gamepadDisconnected", pad: FIRST_PAD}]);
    });

    test("a pad reporting connected false or a shorter list disconnects once", () => {
        const {gamepadWindow, events} = installed();
        const first = fakePad();
        const second = fakePad(OTHER_PAD_ID);
        gamepadWindow.gamepads = [first, second];
        gamepadWindow.flushFrame();
        events.length = 0;
        first.connected = false;
        gamepadWindow.gamepads = [first];
        gamepadWindow.flushFrame();
        gamepadWindow.flushFrame();
        expect(events).toEqual([{type: "gamepadDisconnected", pad: FIRST_PAD}, {type: "gamepadDisconnected", pad: SECOND_PAD}]);
    });

    test("a pad that comes back after disconnecting is connected again from released state", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.flushFrame();
        gamepadWindow.gamepads = [];
        gamepadWindow.flushFrame();
        events.length = 0;
        gamepadWindow.gamepads = [pad];
        gamepadWindow.flushFrame();
        expect(events).toEqual([
            {type: "gamepadConnected", pad: FIRST_PAD, id: PAD_ID, standardMapping: true},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: true, value: 1},
        ]);
    });
});

describe("installGamepadInput buttons", () => {
    test("press and release send the pressed state and value", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.North);
        gamepadWindow.flushFrame();
        release(pad, GamepadButton.North);
        gamepadWindow.flushFrame();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.North, pressed: true, value: 1},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.North, pressed: false, value: 0},
        ]);
    });

    test("an analog value change past the epsilon sends; one within it does not", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        pad.buttons[GamepadButton.LeftTrigger].value = 0.3;
        gamepadWindow.flushFrame();
        pad.buttons[GamepadButton.LeftTrigger].value = 0.3 + WITHIN_EPSILON;
        gamepadWindow.flushFrame();
        pad.buttons[GamepadButton.LeftTrigger].value = 0.3 + PAST_EPSILON;
        gamepadWindow.flushFrame();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.LeftTrigger, pressed: false, value: 0.3},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.LeftTrigger, pressed: false, value: 0.3 + PAST_EPSILON},
        ]);
    });

    test("a pressed change always sends, even when the value barely moved", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        pad.buttons[GamepadButton.RightTrigger].value = 0.5;
        gamepadWindow.flushFrame();
        events.length = 0;
        pad.buttons[GamepadButton.RightTrigger].pressed = true;
        pad.buttons[GamepadButton.RightTrigger].value = 0.5 + WITHIN_EPSILON;
        gamepadWindow.flushFrame();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.RightTrigger, pressed: true, value: 0.5 + WITHIN_EPSILON},
        ]);
    });
});

describe("installGamepadInput axes", () => {
    test("noise within the epsilon sends nothing; a move past it sends", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        pad.axes[GamepadAxis.RightX] = WITHIN_EPSILON;
        gamepadWindow.flushFrame();
        pad.axes[GamepadAxis.RightX] = -WITHIN_EPSILON;
        gamepadWindow.flushFrame();
        expect(events).toEqual([]);
        pad.axes[GamepadAxis.RightX] = PAST_EPSILON;
        gamepadWindow.flushFrame();
        expect(events).toEqual([{type: "gamepadAxis", pad: FIRST_PAD, axis: GamepadAxis.RightX, value: PAST_EPSILON}]);
    });

    test("a return to exactly 0 sends 0 even within the epsilon", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        pad.axes[GamepadAxis.LeftX] = 0.5;
        gamepadWindow.flushFrame();
        pad.axes[GamepadAxis.LeftX] = WITHIN_EPSILON;
        gamepadWindow.flushFrame();
        events.length = 0;
        pad.axes[GamepadAxis.LeftX] = 0;
        gamepadWindow.flushFrame();
        gamepadWindow.flushFrame();
        expect(events).toEqual([{type: "gamepadAxis", pad: FIRST_PAD, axis: GamepadAxis.LeftX, value: 0}]);
    });
});

describe("installGamepadInput ranges and limits", () => {
    test("values past the validator ranges are clamped and NaN becomes 0", () => {
        const {gamepadWindow, events} = installed();
        const pad = fakePad();
        press(pad, GamepadButton.South, 1.0000001);
        pad.buttons[GamepadButton.East].value = -0.2;
        pad.buttons[GamepadButton.East].pressed = true;
        press(pad, GamepadButton.West, Number.NaN);
        pad.axes[GamepadAxis.LeftX] = 1.2;
        pad.axes[GamepadAxis.LeftY] = -1.5;
        pad.axes[GamepadAxis.RightX] = Number.NaN;
        pad.axes[GamepadAxis.RightY] = Number.POSITIVE_INFINITY;
        gamepadWindow.gamepads = [pad];
        gamepadWindow.flushFrame();
        expect(events).toEqual([
            {type: "gamepadConnected", pad: FIRST_PAD, id: PAD_ID, standardMapping: true},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: true, value: 1},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.East, pressed: true, value: 0},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.West, pressed: true, value: 0},
            {type: "gamepadAxis", pad: FIRST_PAD, axis: GamepadAxis.LeftX, value: 1},
            {type: "gamepadAxis", pad: FIRST_PAD, axis: GamepadAxis.LeftY, value: -1},
        ]);
        expect(events.every(event => isInputEvent(event))).toBe(true);
    });

    test("slots, buttons and axes past the limits are ignored", () => {
        const {gamepadWindow, events} = installed();
        const pad = fakePad(PAD_ID, NO_MAPPING, CHROMIUM_GAMEPAD_BUTTON_LIMIT + 1, CHROMIUM_GAMEPAD_AXIS_LIMIT + 1);
        press(pad, CHROMIUM_GAMEPAD_BUTTON_LIMIT - 1);
        press(pad, CHROMIUM_GAMEPAD_BUTTON_LIMIT);
        pad.axes[CHROMIUM_GAMEPAD_AXIS_LIMIT - 1] = 0.5;
        pad.axes[CHROMIUM_GAMEPAD_AXIS_LIMIT] = 0.5;
        const slots: (GamepadSource | null)[] = new Array<GamepadSource | null>(GAMEPAD_SLOT_LIMIT).fill(null);
        slots.push(fakePad(OTHER_PAD_ID));
        slots[GAMEPAD_SLOT_LIMIT - 1] = pad;
        gamepadWindow.gamepads = slots;
        gamepadWindow.flushFrame();
        const lastPad = GAMEPAD_SLOT_LIMIT - 1;
        expect(events).toEqual([
            {type: "gamepadConnected", pad: lastPad, id: PAD_ID, standardMapping: false},
            {type: "gamepadButton", pad: lastPad, button: (CHROMIUM_GAMEPAD_BUTTON_LIMIT - 1) as GamepadButton, pressed: true, value: 1},
            {type: "gamepadAxis", pad: lastPad, axis: (CHROMIUM_GAMEPAD_AXIS_LIMIT - 1) as GamepadAxis, value: 0.5},
        ]);
    });

    test("the slot is the array index, not the pad's own index", () => {
        const {gamepadWindow, events} = installed();
        const pad = fakePad();
        pad.index = 3;
        gamepadWindow.gamepads = [null, null, pad];
        gamepadWindow.flushFrame();
        expect(events).toEqual([{type: "gamepadConnected", pad: 2, id: PAD_ID, standardMapping: true}]);
    });
});

describe("installGamepadInput focus", () => {
    test("focus loss stops polling and sends nothing", () => {
        const {target, gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.flushFrame();
        events.length = 0;
        const pending = gamepadWindow.pendingFrames();
        const polls = gamepadWindow.polls;
        target.dispatch("focusout", {});
        expect(gamepadWindow.cancelled).toEqual(pending);
        expect(gamepadWindow.pendingFrames()).toEqual([]);
        release(pad, GamepadButton.South);
        gamepadWindow.flushFrame();
        expect(gamepadWindow.polls).toBe(polls);
        expect(events).toEqual([]);
    });

    test("on focus gain a still-held button and a deflected axis are sent again", () => {
        const {target, gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        pad.axes[GamepadAxis.LeftX] = -0.5;
        gamepadWindow.flushFrame();
        events.length = 0;
        target.dispatch("focusout", {});
        target.dispatch("focusin", {});
        gamepadWindow.flushFrame();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: true, value: 1},
            {type: "gamepadAxis", pad: FIRST_PAD, axis: GamepadAxis.LeftX, value: -0.5},
        ]);
    });

    test("focus moves within the target are ignored", () => {
        const {target, gamepadWindow} = connectedAndPolled();
        const child = {};
        target.descendants.add(child);
        const pending = gamepadWindow.pendingFrames();
        target.dispatch("focusout", {relatedTarget: child});
        target.dispatch("focusin", {relatedTarget: target});
        expect(gamepadWindow.cancelled).toEqual([]);
        expect(gamepadWindow.pendingFrames()).toEqual(pending);
    });

    test("a repeated focusin schedules no second frame", () => {
        const {target, gamepadWindow} = installed();
        target.dispatch("focusin", {});
        expect(gamepadWindow.pendingFrames().length).toBe(1);
    });
});

describe("installGamepadInput uninstall", () => {
    test("uninstall cancels the pending frame on the window that scheduled it and removes the listeners", () => {
        const target = new FakeTarget();
        const first = new FakeWindow();
        const second = new FakeWindow();
        let current = first;
        const uninstall = installGamepadInput(target, {sink: validatingSink([]), windowOf: () => current, focused: FOCUSED});
        expect(target.registrations.map(registration => registration.type).sort()).toEqual(["focusin", "focusout"]);
        const pending = first.pendingFrames();
        current = second;
        uninstall();
        expect(first.cancelled).toEqual(pending);
        expect(second.cancelled).toEqual([]);
        expect(first.pendingFrames()).toEqual([]);
        expect(target.registrations).toEqual([]);
    });
});

class FakeContainer extends FakeTarget {
    public constructor(public readonly ownerDocument: GamepadPageDocument | null) {
        super();
    }
}

describe("GAMEPAD_PAGE_FEATURE", () => {
    test("install polls the container's window into the page input when the container holds focus, and its result uninstalls", () => {
        const gamepadWindow = new FakeWindow();
        const focusedChild = {};
        const document = {defaultView: gamepadWindow, activeElement: focusedChild};
        const container = new FakeContainer(document);
        container.descendants.add(focusedChild);
        const events: InputEvent[] = [];
        const uninstall = GAMEPAD_PAGE_FEATURE.install({container, page: {input: validatingSink(events)}});
        gamepadWindow.gamepads = [fakePad()];
        gamepadWindow.flushFrame();
        expect(events).toEqual([{type: "gamepadConnected", pad: FIRST_PAD, id: PAD_ID, standardMapping: true}]);
        const pending = gamepadWindow.pendingFrames();
        uninstall();
        expect(gamepadWindow.cancelled).toEqual(pending);
        expect(container.registrations).toEqual([]);
    });

    test("install waits for focus when the document's active element is outside the container", () => {
        const gamepadWindow = new FakeWindow();
        const container = new FakeContainer({defaultView: gamepadWindow, activeElement: {}});
        GAMEPAD_PAGE_FEATURE.install({container, page: {input: validatingSink([])}});
        expect(gamepadWindow.pendingFrames()).toEqual([]);
        container.dispatch("focusin", {});
        expect(gamepadWindow.pendingFrames().length).toBe(1);
    });
});
