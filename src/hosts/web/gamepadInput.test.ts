import {describe, expect, test} from "../../engine/testing/harness";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {HostCommands} from "../../engine/hostCommands/hostCommands";
import type {HostCommandBatch} from "../../engine/hostCommands/hostCommandBatch";
import {GamepadAxis} from "../../engine/input/gamepadAxis";
import {GamepadButton} from "../../engine/input/gamepadButton";
import {GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES} from "../../engine/input/gamepadCommands";
import {ANY_PAD, Gamepads} from "../../engine/input/gamepads";
import {GamepadSettings} from "../../engine/input/gamepadSettings";
import {CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT, GAMEPAD_SLOT_LIMIT} from "../../engine/input/inputEvent";
import {isInputEvent} from "../../engine/input/inputEventValidation";
import type {GamepadConnectedEvent, InputEvent} from "../../engine/input/inputEvent";
import type {DomListenerOptions} from "./domInputEvents";
import {CHROMIUM_MAX_RUMBLE_DURATION_MS, DUAL_RUMBLE_EFFECT} from "./gamepadCommandPlayer";
import type {GamepadHapticActuator, GamepadRumbleEffect} from "./gamepadCommandPlayer";
import {DEFAULT_GAMEPAD_POLL_INTERVAL_MS, installGamepadInput} from "./gamepadInput";
import {GAMEPAD_PAGE_FEATURE} from "./gamepadPageFeature";
import type {GamepadInputTarget, GamepadPageDocument} from "./gamepadInput";
import type {GamepadSource, GamepadWindow} from "./gamepadSource";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import {connectWorldWorker} from "./worldWorkerPage";
import type {PageTransferable, WorldWorker} from "./worldWorkerPage";
import type {CellWorldDisplay} from "./worldDisplay";
import type {CellSurfaceSize, PageToWorldMessage} from "./worldWorkerProtocol";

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
const HTML_NESTED_TIMER_MINIMUM_DELAY_MS = 4;
const CUSTOM_POLL_INTERVAL_MS = 16;
const NO_LAYOUTS_RESOURCE = undefined;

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
    vibrationActuator?: GamepadHapticActuator | null;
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
    public readonly delaysMs: number[] = [];
    private readonly timers = new Map<number, () => void>();
    private nextHandle = 1;

    public setTimeout(callback: () => void, delayMs: number): number {
        const handle = this.nextHandle++;
        this.delaysMs.push(delayMs);
        this.timers.set(handle, callback);
        return handle;
    }

    public clearTimeout(handle: number): void {
        this.cancelled.push(handle);
        this.timers.delete(handle);
    }

    public pendingTimers(): number[] {
        return [...this.timers.keys()];
    }

    public runTimers(): void {
        const callbacks = [...this.timers.values()];
        this.timers.clear();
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
    setup.gamepadWindow.runTimers();
    setup.events.length = 0;
    return {...setup, pad};
}

describe("installGamepadInput polling", () => {
    test("nothing is scheduled or polled until the target is focused", () => {
        const {target, gamepadWindow, events} = installed(UNFOCUSED);
        gamepadWindow.gamepads = [fakePad()];
        expect(gamepadWindow.pendingTimers()).toEqual([]);
        gamepadWindow.runTimers();
        expect(gamepadWindow.polls).toBe(0);
        target.dispatch("focusin", {});
        expect(gamepadWindow.pendingTimers().length).toBe(1);
        gamepadWindow.runTimers();
        expect(gamepadWindow.polls).toBe(1);
        expect(events.map(event => event.type)).toEqual(["gamepadConnected"]);
    });

    test("a focused install polls once per timer", () => {
        const {gamepadWindow} = installed();
        gamepadWindow.runTimers();
        gamepadWindow.runTimers();
        gamepadWindow.runTimers();
        expect(gamepadWindow.polls).toBe(3);
        expect(gamepadWindow.pendingTimers().length).toBe(1);
    });

    test("a quiet poll sends nothing and schedules the next poll", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        pad.axes[GamepadAxis.LeftX] = 0.5;
        gamepadWindow.runTimers();
        events.length = 0;
        gamepadWindow.runTimers();
        expect(events).toEqual([]);
        expect(gamepadWindow.pendingTimers().length).toBe(1);
    });

    test("polls are scheduled on the window windowOf names at scheduling time", () => {
        const target = new FakeTarget();
        const first = new FakeWindow();
        const second = new FakeWindow();
        let current = first;
        installGamepadInput(target, {sink: validatingSink([]), windowOf: () => current, focused: FOCUSED});
        current = second;
        first.runTimers();
        expect(first.polls).toBe(1);
        expect(second.pendingTimers().length).toBe(1);
        second.runTimers();
        expect(second.polls).toBe(1);
    });
});

describe("installGamepadInput poll interval", () => {
    function delaysWith(pollIntervalMs: number | undefined): number[] {
        const gamepadWindow = new FakeWindow();
        installGamepadInput(new FakeTarget(), {sink: validatingSink([]), windowOf: () => gamepadWindow, focused: FOCUSED, pollIntervalMs});
        gamepadWindow.runTimers();
        return gamepadWindow.delaysMs;
    }

    test("every poll is scheduled with the default interval, HTML's 4 ms nested timer minimum, when the option is missing", () => {
        const gamepadWindow = new FakeWindow();
        installGamepadInput(new FakeTarget(), {sink: validatingSink([]), windowOf: () => gamepadWindow, focused: FOCUSED});
        gamepadWindow.runTimers();
        expect(DEFAULT_GAMEPAD_POLL_INTERVAL_MS).toBe(HTML_NESTED_TIMER_MINIMUM_DELAY_MS);
        expect(gamepadWindow.delaysMs).toEqual([DEFAULT_GAMEPAD_POLL_INTERVAL_MS, DEFAULT_GAMEPAD_POLL_INTERVAL_MS]);
    });

    test("a custom interval at or above the default applies", () => {
        expect(delaysWith(CUSTOM_POLL_INTERVAL_MS)).toEqual([CUSTOM_POLL_INTERVAL_MS, CUSTOM_POLL_INTERVAL_MS]);
        expect(delaysWith(DEFAULT_GAMEPAD_POLL_INTERVAL_MS)).toEqual([DEFAULT_GAMEPAD_POLL_INTERVAL_MS, DEFAULT_GAMEPAD_POLL_INTERVAL_MS]);
    });

    test("a non-finite interval or one below the default falls back to the default", () => {
        const invalid = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -1, DEFAULT_GAMEPAD_POLL_INTERVAL_MS - 1];
        expect(invalid.map(delaysWith)).toEqual(invalid.map(() => [DEFAULT_GAMEPAD_POLL_INTERVAL_MS, DEFAULT_GAMEPAD_POLL_INTERVAL_MS]));
    });

    test("a press and a release seen by two consecutive polls both reach the sink", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.runTimers();
        release(pad, GamepadButton.South);
        gamepadWindow.runTimers();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: true, value: 1},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: false, value: 0},
        ]);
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
        gamepadWindow.runTimers();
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
        gamepadWindow.runTimers();
        expect(events).toEqual([{type: "gamepadConnected", pad: FIRST_PAD, id: RAW_PAD_ID, standardMapping: false}]);
    });

    test("an id change in the same slot is a reconnect that re-sends what the new pad holds", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.runTimers();
        events.length = 0;
        const other = fakePad(OTHER_PAD_ID);
        press(other, GamepadButton.South);
        gamepadWindow.gamepads = [other];
        gamepadWindow.runTimers();
        expect(events).toEqual([
            {type: "gamepadConnected", pad: FIRST_PAD, id: OTHER_PAD_ID, standardMapping: true},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: true, value: 1},
        ]);
    });

    test("a null slot sends gamepadDisconnected once, without button releases", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.runTimers();
        events.length = 0;
        gamepadWindow.gamepads = [null];
        gamepadWindow.runTimers();
        gamepadWindow.runTimers();
        expect(events).toEqual([{type: "gamepadDisconnected", pad: FIRST_PAD}]);
    });

    test("a pad reporting connected false or a shorter list disconnects once", () => {
        const {gamepadWindow, events} = installed();
        const first = fakePad();
        const second = fakePad(OTHER_PAD_ID);
        gamepadWindow.gamepads = [first, second];
        gamepadWindow.runTimers();
        events.length = 0;
        first.connected = false;
        gamepadWindow.gamepads = [first];
        gamepadWindow.runTimers();
        gamepadWindow.runTimers();
        expect(events).toEqual([{type: "gamepadDisconnected", pad: FIRST_PAD}, {type: "gamepadDisconnected", pad: SECOND_PAD}]);
    });

    test("a pad that comes back after disconnecting is connected again from released state", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.runTimers();
        gamepadWindow.gamepads = [];
        gamepadWindow.runTimers();
        events.length = 0;
        gamepadWindow.gamepads = [pad];
        gamepadWindow.runTimers();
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
        gamepadWindow.runTimers();
        release(pad, GamepadButton.North);
        gamepadWindow.runTimers();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.North, pressed: true, value: 1},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.North, pressed: false, value: 0},
        ]);
    });

    test("an analog value change past the epsilon sends; one within it does not", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        pad.buttons[GamepadButton.LeftTrigger].value = 0.3;
        gamepadWindow.runTimers();
        pad.buttons[GamepadButton.LeftTrigger].value = 0.3 + WITHIN_EPSILON;
        gamepadWindow.runTimers();
        pad.buttons[GamepadButton.LeftTrigger].value = 0.3 + PAST_EPSILON;
        gamepadWindow.runTimers();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.LeftTrigger, pressed: false, value: 0.3},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.LeftTrigger, pressed: false, value: 0.3 + PAST_EPSILON},
        ]);
    });

    test("a pressed change always sends, even when the value barely moved", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        pad.buttons[GamepadButton.RightTrigger].value = 0.5;
        gamepadWindow.runTimers();
        events.length = 0;
        pad.buttons[GamepadButton.RightTrigger].pressed = true;
        pad.buttons[GamepadButton.RightTrigger].value = 0.5 + WITHIN_EPSILON;
        gamepadWindow.runTimers();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.RightTrigger, pressed: true, value: 0.5 + WITHIN_EPSILON},
        ]);
    });
});

describe("installGamepadInput axes", () => {
    test("noise within the epsilon sends nothing; a move past it sends", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        pad.axes[GamepadAxis.RightX] = WITHIN_EPSILON;
        gamepadWindow.runTimers();
        pad.axes[GamepadAxis.RightX] = -WITHIN_EPSILON;
        gamepadWindow.runTimers();
        expect(events).toEqual([]);
        pad.axes[GamepadAxis.RightX] = PAST_EPSILON;
        gamepadWindow.runTimers();
        expect(events).toEqual([{type: "gamepadAxis", pad: FIRST_PAD, axis: GamepadAxis.RightX, value: PAST_EPSILON}]);
    });

    test("a return to exactly 0 sends 0 even within the epsilon", () => {
        const {gamepadWindow, events, pad} = connectedAndPolled();
        pad.axes[GamepadAxis.LeftX] = 0.5;
        gamepadWindow.runTimers();
        pad.axes[GamepadAxis.LeftX] = WITHIN_EPSILON;
        gamepadWindow.runTimers();
        events.length = 0;
        pad.axes[GamepadAxis.LeftX] = 0;
        gamepadWindow.runTimers();
        gamepadWindow.runTimers();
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
        gamepadWindow.runTimers();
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
        gamepadWindow.runTimers();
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
        gamepadWindow.runTimers();
        expect(events).toEqual([{type: "gamepadConnected", pad: 2, id: PAD_ID, standardMapping: true}]);
    });
});

describe("installGamepadInput focus", () => {
    test("focus loss stops polling and sends nothing", () => {
        const {target, gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        gamepadWindow.runTimers();
        events.length = 0;
        const pending = gamepadWindow.pendingTimers();
        const polls = gamepadWindow.polls;
        target.dispatch("focusout", {});
        expect(gamepadWindow.cancelled).toEqual(pending);
        expect(gamepadWindow.pendingTimers()).toEqual([]);
        release(pad, GamepadButton.South);
        gamepadWindow.runTimers();
        expect(gamepadWindow.polls).toBe(polls);
        expect(events).toEqual([]);
    });

    test("on focus gain a still-held button and a deflected axis are sent again", () => {
        const {target, gamepadWindow, events, pad} = connectedAndPolled();
        press(pad, GamepadButton.South);
        pad.axes[GamepadAxis.LeftX] = -0.5;
        gamepadWindow.runTimers();
        events.length = 0;
        target.dispatch("focusout", {});
        target.dispatch("focusin", {});
        gamepadWindow.runTimers();
        expect(events).toEqual([
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: true, value: 1},
            {type: "gamepadAxis", pad: FIRST_PAD, axis: GamepadAxis.LeftX, value: -0.5},
        ]);
    });

    test("focus moves within the target are ignored", () => {
        const {target, gamepadWindow} = connectedAndPolled();
        const child = {};
        target.descendants.add(child);
        const pending = gamepadWindow.pendingTimers();
        target.dispatch("focusout", {relatedTarget: child});
        target.dispatch("focusin", {relatedTarget: target});
        expect(gamepadWindow.cancelled).toEqual([]);
        expect(gamepadWindow.pendingTimers()).toEqual(pending);
    });

    test("a repeated focusin schedules no second poll", () => {
        const {target, gamepadWindow} = installed();
        target.dispatch("focusin", {});
        expect(gamepadWindow.pendingTimers().length).toBe(1);
    });
});

describe("installGamepadInput uninstall", () => {
    test("uninstall cancels the pending poll on the window that scheduled it and removes the listeners", () => {
        const target = new FakeTarget();
        const first = new FakeWindow();
        const second = new FakeWindow();
        let current = first;
        const uninstall = installGamepadInput(target, {sink: validatingSink([]), windowOf: () => current, focused: FOCUSED});
        expect(target.registrations.map(registration => registration.type).sort()).toEqual(["focusin", "focusout"]);
        const pending = first.pendingTimers();
        current = second;
        uninstall();
        expect(first.cancelled).toEqual(pending);
        expect(second.cancelled).toEqual([]);
        expect(first.pendingTimers()).toEqual([]);
        expect(target.registrations).toEqual([]);
    });
});

class FakeContainer extends FakeTarget {
    public constructor(public readonly ownerDocument: GamepadPageDocument | null) {
        super();
    }
}

type WorkerListener = (event: {readonly data: unknown}) => void;

class FakeWorldWorker implements WorldWorker {
    public readonly posted: PageToWorldMessage[] = [];
    private readonly listeners: WorkerListener[] = [];

    public postMessage(message: PageToWorldMessage, _transfer: PageTransferable[]): void {
        this.posted.push(message);
    }

    public addEventListener(type: string, listener: (event: never) => void): void {
        if (type === "message") this.listeners.push(listener as WorkerListener);
    }

    public play(batch: HostCommandBatch): void {
        const data = {type: "hostCommands", channels: [...batch.channels], records: batch.records.slice(), payloads: [...batch.payloads]};
        for (const listener of [...this.listeners]) listener({data});
    }

    public terminate(): void {}

    public inputEvents(): InputEvent[] {
        const events = this.posted.flatMap(message => message.type === "inputEvents" ? message.events : []);
        const invalid = events.filter(event => !isInputEvent(event));
        if (invalid.length > 0) throw new Error(`invalid input events ${JSON.stringify(invalid)}`);
        return events;
    }
}

const PAGE_SURFACE: CellSurfaceSize = {kind: "cells", columns: 80, rows: 24};
const PAGE_NAME = "the pad demo";
const STICK_DEFLECTION = 0.75;

const PAGE_DISPLAY: CellWorldDisplay = {
    surfaceSize: () => PAGE_SURFACE,
    onResize: () => () => {},
    showStatus: () => {},
    hideStatus: () => {},
    showError: () => {},
    presentCells: () => {},
};

function connectedPageContext(container: FakeContainer): {readonly context: PageHostContext, readonly worker: FakeWorldWorker} {
    const worker = new FakeWorldWorker();
    const page = connectWorldWorker(PAGE_DISPLAY, worker, {name: PAGE_NAME});
    return {context: {container: container as unknown as HTMLElement, page}, worker};
}

function focusedContainer(gamepadWindow: FakeWindow): FakeContainer {
    const focusedChild = {};
    const container = new FakeContainer({defaultView: gamepadWindow, activeElement: focusedChild});
    container.descendants.add(focusedChild);
    return container;
}

async function flushedPageInput(): Promise<void> {
    await Promise.resolve();
}

describe("GAMEPAD_PAGE_FEATURE", () => {
    test("install polls the container's window into the page input when the container holds focus, and its result uninstalls", async () => {
        const gamepadWindow = new FakeWindow();
        const container = focusedContainer(gamepadWindow);
        const {context, worker} = connectedPageContext(container);
        const uninstall = GAMEPAD_PAGE_FEATURE.install(context);
        gamepadWindow.gamepads = [fakePad()];
        gamepadWindow.runTimers();
        await flushedPageInput();
        expect(worker.inputEvents()).toEqual([{type: "gamepadConnected", pad: FIRST_PAD, id: PAD_ID, standardMapping: true}]);
        const pending = gamepadWindow.pendingTimers();
        uninstall();
        expect(gamepadWindow.cancelled).toEqual(pending);
        expect(container.registrations).toEqual([]);
    });

    test("install waits for focus when the document's active element is outside the container", () => {
        const gamepadWindow = new FakeWindow();
        const container = new FakeContainer({defaultView: gamepadWindow, activeElement: {}});
        GAMEPAD_PAGE_FEATURE.install(connectedPageContext(container).context);
        expect(gamepadWindow.pendingTimers()).toEqual([]);
        container.dispatch("focusin", {});
        expect(gamepadWindow.pendingTimers().length).toBe(1);
    });

    test("installed as a page host feature, a polled pad's pressed button and deflected stick reach the world worker as one input batch", async () => {
        const gamepadWindow = new FakeWindow();
        const {context, worker} = connectedPageContext(focusedContainer(gamepadWindow));
        const features: readonly PageHostFeature[] = [GAMEPAD_PAGE_FEATURE];
        const uninstalls = features.map(feature => feature.install(context));
        const pad = fakePad();
        press(pad, GamepadButton.South);
        pad.axes[GamepadAxis.LeftX] = STICK_DEFLECTION;
        gamepadWindow.gamepads = [pad];
        gamepadWindow.runTimers();
        await flushedPageInput();
        expect(worker.posted.filter(message => message.type === "inputEvents").length).toBe(1);
        expect(worker.inputEvents()).toEqual([
            {type: "gamepadConnected", pad: FIRST_PAD, id: PAD_ID, standardMapping: true},
            {type: "gamepadButton", pad: FIRST_PAD, button: GamepadButton.South, pressed: true, value: 1},
            {type: "gamepadAxis", pad: FIRST_PAD, axis: GamepadAxis.LeftX, value: STICK_DEFLECTION},
        ]);
        for (const uninstall of uninstalls) uninstall();
        expect(gamepadWindow.pendingTimers()).toEqual([]);
    });
});

interface PlayedEffect {
    readonly type: string;
    readonly params: GamepadRumbleEffect;
}

const REJECTS = true;

class FakeActuator implements GamepadHapticActuator {
    public readonly effects: PlayedEffect[] = [];
    public resets = 0;
    public rejectionCaught = false;

    public constructor(private readonly rejects = !REJECTS) {
    }

    public playEffect(type: typeof DUAL_RUMBLE_EFFECT, params: GamepadRumbleEffect): Promise<unknown> {
        this.effects.push({type, params});
        return this.settled();
    }

    public reset(): Promise<unknown> {
        this.resets++;
        return this.settled();
    }

    private settled(): Promise<unknown> {
        if (!this.rejects) return Promise.resolve();
        const rejection = Promise.reject(new Error("NotSupportedError"));
        const catchRejection = rejection.catch.bind(rejection);
        rejection.catch = <T>(handler?: ((reason: unknown) => T | PromiseLike<T>) | null) => {
            this.rejectionCaught = true;
            return catchRejection(handler);
        };
        return rejection;
    }
}

const RUMBLE_MS = 250;
const LONG_RUMBLE_MS = 9000;
const STOP_MS = 0;
const STRONG = 0.8;
const WEAK = 0.3;

function rumblingPad(actuator: GamepadHapticActuator | null | undefined, id = PAD_ID): FakePad {
    const pad = fakePad(id);
    pad.vibrationActuator = actuator;
    return pad;
}

interface RoutedFeature {
    readonly gamepadWindow: FakeWindow;
    readonly context: PageHostContext;
    readonly uninstall: () => void;
    send(record: (gamepads: Gamepads, commands: HostCommands) => void): void;
}

function engineConnectedEvents(gamepads: readonly (GamepadSource | null)[]): GamepadConnectedEvent[] {
    const events: GamepadConnectedEvent[] = [];
    gamepads.forEach((pad, slot) => {
        if (pad !== null && pad.connected) events.push({type: "gamepadConnected", pad: slot, id: pad.id, standardMapping: pad.mapping === STANDARD_MAPPING});
    });
    return events;
}

function routedFeature(gamepads: readonly (GamepadSource | null)[]): RoutedFeature {
    const gamepadWindow = new FakeWindow();
    gamepadWindow.gamepads = [...gamepads];
    const {context, worker} = connectedPageContext(focusedContainer(gamepadWindow));
    const uninstall = GAMEPAD_PAGE_FEATURE.install(context);
    const commands = new HostCommands(), pads = new Gamepads();
    commands.player = worker;
    pads.useHostCommands(commands);
    pads.beginFrame(engineConnectedEvents(gamepads), new GamepadSettings(), NO_LAYOUTS_RESOURCE);
    return {
        gamepadWindow,
        context,
        uninstall,
        send: record => {
            record(pads, commands);
            commands.playBack();
        },
    };
}

function recordPollInterval(commands: HostCommands, ms: number): void {
    commands.beginRecord(commands.channel(GAMEPAD_CHANNEL_NAME), GAMEPAD_OPCODES.setPollInterval);
    commands.pushField(ms);
}

describe("GAMEPAD_PAGE_FEATURE gamepad host commands", () => {
    test("a rumble reaches the addressed pad's actuator as a dual-rumble effect, and no other pad's", () => {
        const first = new FakeActuator(), second = new FakeActuator();
        const {send} = routedFeature([rumblingPad(first), rumblingPad(second, OTHER_PAD_ID)]);
        send(pads => pads.rumble(SECOND_PAD, RUMBLE_MS, STRONG, WEAK));
        expect(second.effects).toEqual([{type: DUAL_RUMBLE_EFFECT, params: {duration: RUMBLE_MS, strongMagnitude: STRONG, weakMagnitude: WEAK}}]);
        expect(first.effects).toEqual([]);
    });

    test("ANY_PAD rumbles every connected pad, and a duration past Chromium's maximum is clamped to it", () => {
        const first = new FakeActuator(), second = new FakeActuator(), gone = new FakeActuator();
        const disconnected = rumblingPad(gone);
        disconnected.connected = false;
        const {send} = routedFeature([rumblingPad(first), null, rumblingPad(second, OTHER_PAD_ID), disconnected]);
        send(pads => pads.rumble(ANY_PAD, LONG_RUMBLE_MS, STRONG, WEAK));
        const clamped = {type: DUAL_RUMBLE_EFFECT, params: {duration: CHROMIUM_MAX_RUMBLE_DURATION_MS, strongMagnitude: STRONG, weakMagnitude: WEAK}};
        expect([first.effects, second.effects, gone.effects]).toEqual([[clamped], [clamped], []]);
    });

    test("duration 0 resets the actuator instead of playing an effect", () => {
        const actuator = new FakeActuator();
        const {send} = routedFeature([rumblingPad(actuator)]);
        send(pads => pads.rumble(FIRST_PAD, STOP_MS, STRONG, WEAK));
        expect([actuator.resets, actuator.effects.length]).toEqual([1, 0]);
    });

    test("a pad without an actuator, with a null one, or with one missing its methods is left alone without an error", async () => {
        const {send} = routedFeature([rumblingPad(undefined), rumblingPad(null, OTHER_PAD_ID), rumblingPad({}, RAW_PAD_ID)]);
        const captured = await capturedConsole(() => send(pads => {
            pads.rumble(ANY_PAD, RUMBLE_MS, STRONG, WEAK);
            pads.rumble(ANY_PAD, STOP_MS, STRONG, WEAK);
        }));
        expect(captured.errors).toEqual([]);
    });

    test("a rejected playEffect or reset is caught", async () => {
        const actuator = new FakeActuator(REJECTS);
        const {send} = routedFeature([rumblingPad(actuator)]);
        send(pads => pads.rumble(FIRST_PAD, RUMBLE_MS, STRONG, WEAK));
        expect(actuator.rejectionCaught).toBe(true);
        actuator.rejectionCaught = false;
        send(pads => pads.rumble(FIRST_PAD, STOP_MS, STRONG, WEAK));
        expect(actuator.rejectionCaught).toBe(true);
        await Promise.resolve();
    });

    test("setPollInterval changes the interval from the next scheduled poll, with the option's validation", () => {
        const {gamepadWindow, send} = routedFeature([]);
        send((_pads, commands) => recordPollInterval(commands, CUSTOM_POLL_INTERVAL_MS));
        gamepadWindow.runTimers();
        gamepadWindow.runTimers();
        send((_pads, commands) => recordPollInterval(commands, DEFAULT_GAMEPAD_POLL_INTERVAL_MS - 1));
        gamepadWindow.runTimers();
        expect(gamepadWindow.delaysMs).toEqual([DEFAULT_GAMEPAD_POLL_INTERVAL_MS, CUSTOM_POLL_INTERVAL_MS, CUSTOM_POLL_INTERVAL_MS, DEFAULT_GAMEPAD_POLL_INTERVAL_MS]);
    });

    test("a hosted game's rumble reaches the pad, and its poll interval leaves the page's own alone", () => {
        const actuator = new FakeActuator();
        const {gamepadWindow, send} = routedFeature([rumblingPad(actuator)]);
        send((_pads, commands) => {
            const hosted = new HostCommands(), hostedPads = new Gamepads();
            hosted.player = commands.openScope();
            hostedPads.useHostCommands(hosted);
            hostedPads.beginFrame(engineConnectedEvents(gamepadWindow.gamepads), new GamepadSettings(), NO_LAYOUTS_RESOURCE);
            hostedPads.rumble(FIRST_PAD, RUMBLE_MS, STRONG, WEAK);
            recordPollInterval(hosted, CUSTOM_POLL_INTERVAL_MS);
            hosted.playBack();
        });
        gamepadWindow.runTimers();
        expect(actuator.effects.length).toBe(1);
        expect(new Set(gamepadWindow.delaysMs)).toEqual(new Set([DEFAULT_GAMEPAD_POLL_INTERVAL_MS]));
    });

    test("uninstall stops handling the gamepad channel, so the feature installs on the same page again", () => {
        const actuator = new FakeActuator();
        const {context, uninstall, send} = routedFeature([rumblingPad(actuator)]);
        uninstall();
        send(pads => pads.rumble(FIRST_PAD, RUMBLE_MS, STRONG, WEAK));
        expect(actuator.effects).toEqual([]);
        const reinstalled = GAMEPAD_PAGE_FEATURE.install(context);
        send(pads => pads.rumble(FIRST_PAD, RUMBLE_MS, STRONG, WEAK));
        expect(actuator.effects.length).toBe(1);
        reinstalled();
    });
});
