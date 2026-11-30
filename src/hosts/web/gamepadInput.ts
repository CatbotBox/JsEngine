import {CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT, GAMEPAD_SLOT_LIMIT} from "../../engine/input/inputEvent";
import type {InputEventSink} from "../../engine/input/inputEvent";
import type {GamepadAxis} from "../../engine/input/gamepadAxis";
import type {GamepadButton} from "../../engine/input/gamepadButton";
import type {DomFocusEvent, DomListenerOptions} from "./domInput";

export interface GamepadButtonSource {
    readonly pressed: boolean;
    readonly value: number;
}

export interface GamepadSource {
    readonly index: number;
    readonly id: string;
    readonly mapping: string;
    readonly connected: boolean;
    readonly buttons: readonly GamepadButtonSource[];
    readonly axes: readonly number[];
}

export interface GamepadNavigator {
    getGamepads?(): readonly (GamepadSource | null)[];
}

export interface GamepadWindow {
    readonly navigator: GamepadNavigator;
    setTimeout(callback: () => void, delayMs: number): number;
    clearTimeout(handle: number): void;
}

export interface GamepadInputEventMap {
    focusin: DomFocusEvent;
    focusout: DomFocusEvent;
}

export interface GamepadInputTarget {
    addEventListener<K extends keyof GamepadInputEventMap>(type: K, listener: (event: GamepadInputEventMap[K]) => void, options?: DomListenerOptions): void;
    removeEventListener<K extends keyof GamepadInputEventMap>(type: K, listener: (event: GamepadInputEventMap[K]) => void, options?: DomListenerOptions): void;
    contains?(other: unknown): boolean;
}

export interface GamepadInputOptions {
    readonly sink: InputEventSink;
    readonly windowOf: () => GamepadWindow;
    readonly focused: boolean;
    readonly pollIntervalMs?: number;
}

export interface GamepadPageDocument {
    readonly defaultView: GamepadWindow | null;
    readonly activeElement: unknown;
}

export interface GamepadPageContainer extends GamepadInputTarget {
    readonly ownerDocument: GamepadPageDocument | null;
}

export interface GamepadPageContext {
    readonly container: GamepadPageContainer;
    readonly page: {readonly input: InputEventSink};
}

export interface GamepadPageFeature {
    install(context: GamepadPageContext): () => void;
}

const HTML_NESTED_TIMER_MINIMUM_DELAY_MS = 4;
export const DEFAULT_GAMEPAD_POLL_INTERVAL_MS = HTML_NESTED_TIMER_MINIMUM_DELAY_MS;

const CAPTURE: DomListenerOptions = {capture: true};
const STANDARD_MAPPING = "standard";
const BUTTON_VALUE_EPSILON_FRACTION = 0.01;
const AXIS_VALUE_EPSILON_FRACTION = 0.01;
const BUTTON_MIN_VALUE = 0;
const BUTTON_MAX_VALUE = 1;
const AXIS_MIN_VALUE = -1;
const AXIS_MAX_VALUE = 1;
const CENTERED_AXIS_VALUE = 0;
const NON_FINITE_VALUE_REPLACEMENT = 0;
const FLAG_SET = 1;
const FLAG_CLEAR = 0;

function pollIntervalMsOf(requestedMs: number | undefined): number {
    if (requestedMs === undefined || !Number.isFinite(requestedMs) || requestedMs < DEFAULT_GAMEPAD_POLL_INTERVAL_MS) return DEFAULT_GAMEPAD_POLL_INTERVAL_MS;
    return requestedMs;
}

function clampedValue(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) return NON_FINITE_VALUE_REPLACEMENT;
    return value < min ? min : value > max ? max : value;
}

class SentPadState {
    public connected = false;
    public id = "";
    public readonly buttonsPressed = new Uint8Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    public readonly buttonValues = new Float64Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    public readonly axes = new Float64Array(CHROMIUM_GAMEPAD_AXIS_LIMIT);

    public markReleased(): void {
        this.buttonsPressed.fill(FLAG_CLEAR);
        this.buttonValues.fill(BUTTON_MIN_VALUE);
        this.axes.fill(CENTERED_AXIS_VALUE);
    }
}

class GamepadInput {
    private readonly sentPads: (SentPadState | undefined)[] = [];
    private focused: boolean;
    private readonly pollIntervalMs: number;
    private pollWindow: GamepadWindow | undefined;
    private pollHandle = 0;

    public constructor(private readonly target: GamepadInputTarget, private readonly options: GamepadInputOptions) {
        this.focused = options.focused;
        this.pollIntervalMs = pollIntervalMsOf(options.pollIntervalMs);
    }

    public install(): void {
        this.target.addEventListener("focusin", this.onFocusIn, CAPTURE);
        this.target.addEventListener("focusout", this.onFocusOut, CAPTURE);
        if (this.focused) this.schedulePoll();
    }

    public uninstall(): void {
        this.target.removeEventListener("focusin", this.onFocusIn, CAPTURE);
        this.target.removeEventListener("focusout", this.onFocusOut, CAPTURE);
        this.cancelPoll();
    }

    private readonly onFocusIn = (event: DomFocusEvent): void => {
        if (this.movesWithinTarget(event) || this.focused) return;
        this.focused = true;
        this.schedulePoll();
    };

    private readonly onFocusOut = (event: DomFocusEvent): void => {
        if (this.movesWithinTarget(event) || !this.focused) return;
        this.focused = false;
        this.cancelPoll();
        for (let pad = 0; pad < this.sentPads.length; pad++) this.sentPads[pad]?.markReleased();
    };

    private readonly onPollTimer = (): void => {
        const polledWindow = this.pollWindow;
        this.pollWindow = undefined;
        if (polledWindow === undefined) return;
        this.schedulePoll();
        this.poll(polledWindow);
    };

    private schedulePoll(): void {
        if (this.pollWindow !== undefined) return;
        const schedulingWindow = this.options.windowOf();
        this.pollWindow = schedulingWindow;
        this.pollHandle = schedulingWindow.setTimeout(this.onPollTimer, this.pollIntervalMs);
    }

    private cancelPoll(): void {
        const schedulingWindow = this.pollWindow;
        if (schedulingWindow === undefined) return;
        this.pollWindow = undefined;
        schedulingWindow.clearTimeout(this.pollHandle);
    }

    private poll(polledWindow: GamepadWindow): void {
        const gamepads = polledWindow.navigator.getGamepads?.();
        if (gamepads === undefined) return;
        for (let pad = 0; pad < GAMEPAD_SLOT_LIMIT; pad++) {
            const source = pad < gamepads.length ? gamepads[pad] : null;
            if (source === null || source === undefined || !source.connected) this.forgetPad(pad);
            else this.diffPad(pad, source);
        }
    }

    private forgetPad(pad: number): void {
        const sent = this.sentPads[pad];
        if (sent === undefined || !sent.connected) return;
        sent.connected = false;
        sent.id = "";
        this.options.sink.enqueue({type: "gamepadDisconnected", pad});
    }

    private diffPad(pad: number, source: GamepadSource): void {
        let sent = this.sentPads[pad];
        if (sent === undefined || !sent.connected || sent.id !== source.id) {
            if (sent === undefined) {
                sent = new SentPadState();
                this.sentPads[pad] = sent;
            }
            sent.connected = true;
            sent.id = source.id;
            sent.markReleased();
            this.options.sink.enqueue({type: "gamepadConnected", pad, id: source.id, standardMapping: source.mapping === STANDARD_MAPPING});
        }
        this.diffButtons(pad, source.buttons, sent);
        this.diffAxes(pad, source.axes, sent);
    }

    private diffButtons(pad: number, buttons: readonly GamepadButtonSource[], sent: SentPadState): void {
        const count = Math.min(buttons.length, CHROMIUM_GAMEPAD_BUTTON_LIMIT);
        for (let button = 0; button < count; button++) {
            const source = buttons[button];
            const pressed = source.pressed === true;
            const value = clampedValue(source.value, BUTTON_MIN_VALUE, BUTTON_MAX_VALUE);
            const pressedChanged = pressed !== (sent.buttonsPressed[button] === FLAG_SET);
            if (!pressedChanged && Math.abs(value - sent.buttonValues[button]) <= BUTTON_VALUE_EPSILON_FRACTION) continue;
            sent.buttonsPressed[button] = pressed ? FLAG_SET : FLAG_CLEAR;
            sent.buttonValues[button] = value;
            this.options.sink.enqueue({type: "gamepadButton", pad, button: button as GamepadButton, pressed, value});
        }
    }

    private diffAxes(pad: number, axes: readonly number[], sent: SentPadState): void {
        const count = Math.min(axes.length, CHROMIUM_GAMEPAD_AXIS_LIMIT);
        for (let axis = 0; axis < count; axis++) {
            const value = clampedValue(axes[axis], AXIS_MIN_VALUE, AXIS_MAX_VALUE);
            const last = sent.axes[axis];
            const settled = value === CENTERED_AXIS_VALUE && last !== CENTERED_AXIS_VALUE;
            if (!settled && Math.abs(value - last) <= AXIS_VALUE_EPSILON_FRACTION) continue;
            sent.axes[axis] = value;
            this.options.sink.enqueue({type: "gamepadAxis", pad, axis: axis as GamepadAxis, value});
        }
    }

    private movesWithinTarget(event: DomFocusEvent): boolean {
        const other = event.relatedTarget;
        return other !== undefined && other !== null && this.target.contains?.(other) === true;
    }
}

export function installGamepadInput(target: GamepadInputTarget, options: GamepadInputOptions): () => void {
    const input = new GamepadInput(target, options);
    input.install();
    return () => input.uninstall();
}

function globalWindow(): GamepadWindow {
    return globalThis as unknown as GamepadWindow;
}

function containsActiveElement(container: GamepadPageContainer): boolean {
    const active = container.ownerDocument?.activeElement;
    return active !== undefined && active !== null && container.contains?.(active) === true;
}

function installGamepadPageFeature(context: GamepadPageContext): () => void {
    const container = context.container;
    return installGamepadInput(container, {
        sink: context.page.input,
        windowOf: () => container.ownerDocument?.defaultView ?? globalWindow(),
        focused: containsActiveElement(container),
    });
}

export const GAMEPAD_PAGE_FEATURE: GamepadPageFeature = {install: installGamepadPageFeature};
