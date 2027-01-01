import {Resource} from "../core/resource";
import type {HostCommands} from "../hostCommands/hostCommands";
import {asFloat32Array} from "../math/types/vec";
import type {Vec2} from "../math/types/vec";
import type {GamepadAxis, GamepadAxisDirection, GamepadStick} from "./gamepadAxis";
import {GAMEPAD_AXIS_SLOT_COUNT, isTiltAxis} from "./gamepadAxis";
import type {GamepadButton} from "./gamepadButton";
import {GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES} from "./gamepadCommands";
import type {GamepadLayout, GamepadLayouts} from "./gamepadLayouts";
import {ANY_PAD, CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT, GAMEPAD_SLOT_LIMIT} from "./inputEvent";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";
import {DEFAULT_STICK_DEADZONE_FRACTION, DEFAULT_TRIGGER_DEADZONE_FRACTION} from "./gamepadSettings";
import type {GamepadSettings} from "./gamepadSettings";
import type {
    GamepadAxisEvent,
    GamepadButtonEvent,
    GamepadConnectedEvent,
    InputEvent,
} from "./inputEvent";

export {ANY_PAD} from "./inputEvent";

const STICK_COUNT = 2;
const AXES_PER_STICK = 2;
const STANDARD_STICK_AXIS_COUNT = 4;
const X = 0;
const Y = 1;
const FLAG_SET = 1;
const FLAG_CLEAR = 0;
const NO_HOLDERS = 0;
const FULL_DEFLECTION = 1;
const NEUTRAL = 0;
const NO_DEADZONE = 0;
const BELOW_ANY_MAGNITUDE = -1;
const UNMAPPED_INDEX = -1;
const NOT_INVERTED_SIGN = 1;
const INVERTED_SIGN = -1;
const NO_LAYOUTS: readonly GamepadLayout[] = [];
const NO_CHANNEL = -1;
const MIN_RUMBLE_MAGNITUDE = 0;
const MAX_RUMBLE_MAGNITUDE = 1;
const STOP_RUMBLE_DURATION_MS = 0;

class PadState {
    public connected = false;
    public id = "";
    public standardMapping = false;
    public layoutApplied = false;
    public readonly standardButtonOfRaw = new Int16Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT).fill(UNMAPPED_INDEX);
    public readonly standardAxisOfRaw = new Int16Array(CHROMIUM_GAMEPAD_AXIS_LIMIT).fill(UNMAPPED_INDEX);
    public readonly axisSignOfRaw = new Int8Array(CHROMIUM_GAMEPAD_AXIS_LIMIT).fill(NOT_INVERTED_SIGN);
    public readonly values = new Float32Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    public readonly axes = new Float32Array(GAMEPAD_AXIS_SLOT_COUNT);
    public readonly held = new Uint8Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    public readonly pressed = new Uint8Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    public readonly released = new Uint8Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);

    public constructor(public readonly sticksDrift: boolean) {}
}

function isIndexBelow(index: number, limit: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < limit;
}

function layoutMatchingOrUndefined(layouts: readonly GamepadLayout[], id: string): GamepadLayout | undefined {
    const lowerCaseId = id.toLowerCase();
    for (let i = 0; i < layouts.length; i++) {
        const layout = layouts[i];
        if (layout.idContains.length > 0 && lowerCaseId.includes(layout.idContains.toLowerCase())) return layout;
    }
    return undefined;
}

function rumbleMagnitude(magnitude: number): number {
    if (Number.isNaN(magnitude) || magnitude < MIN_RUMBLE_MAGNITUDE) return MIN_RUMBLE_MAGNITUDE;
    return magnitude > MAX_RUMBLE_MAGNITUDE ? MAX_RUMBLE_MAGNITUDE : magnitude;
}

function rumbleDurationMs(durationMs: number): number {
    return Number.isNaN(durationMs) || durationMs < STOP_RUMBLE_DURATION_MS ? STOP_RUMBLE_DURATION_MS : durationMs;
}

function deadzonedMagnitude(magnitude: number, deadzone: number): number {
    if (magnitude <= deadzone) return NEUTRAL;
    return Math.min(FULL_DEFLECTION, (magnitude - deadzone) / (FULL_DEFLECTION - deadzone));
}

function axialDeadzoned(value: number, deadzone: number): number {
    const magnitude = deadzonedMagnitude(Math.abs(value), deadzone);
    if (magnitude === NEUTRAL) return NEUTRAL;
    return value < 0 ? -magnitude : magnitude;
}

export class Gamepads extends Resource {
    private readonly pads: (PadState | undefined)[] = [];
    private readonly anyHolderCounts = new Uint8Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    private readonly anyHeld = new Uint8Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    private readonly anyPressed = new Uint8Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    private readonly anyReleased = new Uint8Array(CHROMIUM_GAMEPAD_BUTTON_LIMIT);
    private readonly stickScratch = new Float32Array(AXES_PER_STICK);
    private transitionsToClear = false;
    private stickDeadzone = DEFAULT_STICK_DEADZONE_FRACTION;
    private triggerDeadzone = DEFAULT_TRIGGER_DEADZONE_FRACTION;
    private layouts: readonly GamepadLayout[] = NO_LAYOUTS;
    private commands: HostCommands | undefined = undefined;
    private channel = NO_CHANNEL;

    public useHostCommands(commands: HostCommands): void {
        if (commands === this.commands) return;
        this.commands = commands;
        this.channel = commands.channel(GAMEPAD_CHANNEL_NAME);
    }

    public rumble(pad: number, durationMs: number, strongMagnitude: number, weakMagnitude: number): void {
        const commands = this.commands;
        if (commands === undefined) throw new Error("Gamepads.rumble needs GAMEPAD_SYSTEMS: bind a pad in the InputMap or use Gamepads so the generator adds them, or call createSystems(world, GAMEPAD_SYSTEMS)");
        if (!this.connected(pad)) return;
        commands.beginRecord(this.channel, GAMEPAD_OPCODES.rumble);
        commands.pushField(pad);
        commands.pushField(rumbleDurationMs(durationMs));
        commands.pushField(rumbleMagnitude(strongMagnitude));
        commands.pushField(rumbleMagnitude(weakMagnitude));
    }

    public beginFrame(events: readonly InputEvent[], settings: GamepadSettings, layoutsOrUndefined: GamepadLayouts | undefined): void {
        this.clearTransitions();
        this.stickDeadzone = settings.stickDeadzone;
        this.triggerDeadzone = settings.triggerDeadzone;
        this.useLayouts(layoutsOrUndefined?.layouts ?? NO_LAYOUTS);
        for (let i = 0; i < events.length; i++) this.apply(events[i]);
    }

    public connected(pad: number): boolean {
        if (pad !== ANY_PAD) return this.connectedPadOrUndefined(pad) !== undefined;
        for (let i = 0; i < this.pads.length; i++) if (this.pads[i]?.connected === true) return true;
        return false;
    }

    public idOrUndefined(pad: number): string | undefined {
        return this.connectedPadOrUndefined(pad)?.id;
    }

    public hasStandardMapping(pad: number): boolean {
        return this.connectedPadOrUndefined(pad)?.standardMapping === true;
    }

    public hasLayout(pad: number): boolean {
        return this.connectedPadOrUndefined(pad)?.layoutApplied === true;
    }

    public buttonHeld(pad: number, button: GamepadButton): boolean {
        return this.buttonFlagSet(pad, button, this.anyHeld, this.pads[pad]?.held);
    }

    public buttonPressed(pad: number, button: GamepadButton): boolean {
        return this.buttonFlagSet(pad, button, this.anyPressed, this.pads[pad]?.pressed);
    }

    public buttonReleased(pad: number, button: GamepadButton): boolean {
        return this.buttonFlagSet(pad, button, this.anyReleased, this.pads[pad]?.released);
    }

    public buttonValue(pad: number, button: GamepadButton): number {
        if (!isIndexBelow(button, CHROMIUM_GAMEPAD_BUTTON_LIMIT)) return NEUTRAL;
        return deadzonedMagnitude(this.rawButtonValue(pad, button), this.triggerDeadzone);
    }

    public axis(pad: number, axis: GamepadAxis): number {
        if (!isIndexBelow(axis, GAMEPAD_AXIS_SLOT_COUNT)) return NEUTRAL;
        if (isTiltAxis(axis)) return this.rawAxis(pad, axis);
        if (axis < STANDARD_STICK_AXIS_COUNT) {
            const stick = this.deadzonedStickInto(this.stickScratch, pad, Math.floor(axis / AXES_PER_STICK));
            return stick[axis % AXES_PER_STICK];
        }
        return axialDeadzoned(this.rawAxis(pad, axis), this.stickDeadzone);
    }

    public directedAxis(pad: number, axis: GamepadAxis, direction: GamepadAxisDirection): number {
        if (pad !== ANY_PAD) return Math.max(NEUTRAL, direction * this.axis(pad, axis));
        let strongest = NEUTRAL;
        for (let i = 0; i < this.pads.length; i++) {
            if (this.pads[i]?.connected === true) strongest = Math.max(strongest, direction * this.axis(i, axis));
        }
        return strongest;
    }

    public rawAxis(pad: number, axis: GamepadAxis): number {
        if (!isIndexBelow(axis, GAMEPAD_AXIS_SLOT_COUNT)) return NEUTRAL;
        if (pad !== ANY_PAD) return this.connectedPadOrUndefined(pad)?.axes[axis] ?? NEUTRAL;
        let strongest = NEUTRAL;
        for (let i = 0; i < this.pads.length; i++) {
            const state = this.pads[i];
            if (state === undefined || !state.connected) continue;
            const value = state.axes[axis];
            if (Math.abs(value) > Math.abs(strongest)) strongest = value;
        }
        return strongest;
    }

    public stickInto(out: Vec2, pad: number, stick: GamepadStick): Vec2 {
        this.deadzonedStickInto(asFloat32Array(out), pad, stick);
        return out;
    }

    private deadzonedStickInto(out: Float32Array, pad: number, stick: number): Float32Array {
        out[X] = NEUTRAL;
        out[Y] = NEUTRAL;
        const state = this.strongestStickPadOrUndefined(pad, stick);
        if (state === undefined) return out;
        const x = state.axes[stick * AXES_PER_STICK + X];
        const y = state.axes[stick * AXES_PER_STICK + Y];
        const magnitude = Math.hypot(x, y);
        const deadzoned = deadzonedMagnitude(magnitude, state.sticksDrift ? this.stickDeadzone : NO_DEADZONE);
        if (magnitude === NEUTRAL || deadzoned === NEUTRAL) return out;
        out[X] = x * deadzoned / magnitude;
        out[Y] = y * deadzoned / magnitude;
        return out;
    }

    private strongestStickPadOrUndefined(pad: number, stick: number): PadState | undefined {
        if (!isIndexBelow(stick, STICK_COUNT)) return undefined;
        if (pad !== ANY_PAD) return this.connectedPadOrUndefined(pad);
        let strongest: PadState | undefined;
        let strongestMagnitude = BELOW_ANY_MAGNITUDE;
        for (let i = 0; i < this.pads.length; i++) {
            const state = this.pads[i];
            if (state === undefined || !state.connected) continue;
            const magnitude = Math.hypot(state.axes[stick * AXES_PER_STICK + X], state.axes[stick * AXES_PER_STICK + Y]);
            if (magnitude <= strongestMagnitude) continue;
            strongest = state;
            strongestMagnitude = magnitude;
        }
        return strongest;
    }

    private rawButtonValue(pad: number, button: number): number {
        if (pad !== ANY_PAD) return this.connectedPadOrUndefined(pad)?.values[button] ?? NEUTRAL;
        let strongest = NEUTRAL;
        for (let i = 0; i < this.pads.length; i++) {
            const state = this.pads[i];
            if (state !== undefined && state.connected && state.values[button] > strongest) strongest = state.values[button];
        }
        return strongest;
    }

    private buttonFlagSet(pad: number, button: number, anyFlags: Uint8Array, padFlagsOrUndefined: Uint8Array | undefined): boolean {
        if (!isIndexBelow(button, CHROMIUM_GAMEPAD_BUTTON_LIMIT)) return false;
        const flags = pad === ANY_PAD ? anyFlags : padFlagsOrUndefined;
        return flags !== undefined && flags[button] === FLAG_SET;
    }

    private connectedPadOrUndefined(pad: number): PadState | undefined {
        const state = this.pads[pad];
        return state !== undefined && state.connected ? state : undefined;
    }

    private clearTransitions(): void {
        if (!this.transitionsToClear) return;
        this.transitionsToClear = false;
        this.anyPressed.fill(FLAG_CLEAR);
        this.anyReleased.fill(FLAG_CLEAR);
        for (let i = 0; i < this.pads.length; i++) {
            const state = this.pads[i];
            if (state === undefined) continue;
            state.pressed.fill(FLAG_CLEAR);
            state.released.fill(FLAG_CLEAR);
        }
    }

    private apply(event: InputEvent): void {
        switch (event.type) {
            case "gamepadConnected":
                this.connect(event);
                break;
            case "gamepadDisconnected":
                this.disconnect(event.pad);
                break;
            case "gamepadButton":
                this.applyButton(event);
                break;
            case "gamepadAxis":
                this.applyAxis(event);
                break;
            case "focus":
                if (!event.focused) this.releaseEveryPad();
                break;
            default:
                break;
        }
    }

    private connect(event: GamepadConnectedEvent): void {
        if (!isIndexBelow(event.pad, GAMEPAD_SLOT_LIMIT)) return;
        const state = this.pads[event.pad] ?? this.createPad(event.pad);
        this.releaseAndZero(state);
        state.connected = true;
        state.id = event.id;
        state.standardMapping = event.standardMapping;
        this.resolveLayout(state);
    }

    private useLayouts(layouts: readonly GamepadLayout[]): void {
        if (layouts === this.layouts) return;
        this.layouts = layouts;
        for (let i = 0; i < this.pads.length; i++) {
            const state = this.pads[i];
            if (state === undefined || !state.connected || state.standardMapping) continue;
            this.releaseAndZero(state);
            this.resolveLayout(state);
        }
    }

    private resolveLayout(state: PadState): void {
        state.layoutApplied = false;
        state.standardButtonOfRaw.fill(UNMAPPED_INDEX);
        state.standardAxisOfRaw.fill(UNMAPPED_INDEX);
        state.axisSignOfRaw.fill(NOT_INVERTED_SIGN);
        if (state.standardMapping) return;
        const layout = layoutMatchingOrUndefined(this.layouts, state.id);
        if (layout === undefined) return;
        state.layoutApplied = true;
        for (let i = 0; i < layout.buttons.length; i++) {
            const {button, raw} = layout.buttons[i];
            if (!isIndexBelow(raw, CHROMIUM_GAMEPAD_BUTTON_LIMIT) || !isIndexBelow(button, CHROMIUM_GAMEPAD_BUTTON_LIMIT)) continue;
            if (state.standardButtonOfRaw[raw] === UNMAPPED_INDEX) state.standardButtonOfRaw[raw] = button;
        }
        for (let i = 0; i < layout.axes.length; i++) {
            const {axis, raw, inverted} = layout.axes[i];
            if (!isIndexBelow(raw, CHROMIUM_GAMEPAD_AXIS_LIMIT) || !isIndexBelow(axis, CHROMIUM_GAMEPAD_AXIS_LIMIT)) continue;
            if (state.standardAxisOfRaw[raw] !== UNMAPPED_INDEX) continue;
            state.standardAxisOfRaw[raw] = axis;
            state.axisSignOfRaw[raw] = inverted ? INVERTED_SIGN : NOT_INVERTED_SIGN;
        }
    }

    private createPad(pad: number): PadState {
        while (this.pads.length < pad) this.pads.push(undefined);
        const state = new PadState(pad !== TOUCH_CONTROLS_PAD);
        this.pads[pad] = state;
        return state;
    }

    private disconnect(pad: number): void {
        const state = this.connectedPadOrUndefined(pad);
        if (state === undefined) return;
        this.releaseAndZero(state);
        state.connected = false;
        state.id = "";
        state.standardMapping = false;
        state.layoutApplied = false;
    }

    private applyButton(event: GamepadButtonEvent): void {
        const state = this.connectedPadOrUndefined(event.pad);
        if (state === undefined || !isIndexBelow(event.button, CHROMIUM_GAMEPAD_BUTTON_LIMIT)) return;
        const button = state.layoutApplied ? state.standardButtonOfRaw[event.button] : event.button;
        if (button === UNMAPPED_INDEX) return;
        state.values[button] = event.value;
        const wasHeld = state.held[button] === FLAG_SET;
        if (event.pressed === wasHeld) return;
        if (event.pressed) this.pressButton(state, button);
        else this.releaseButton(state, button);
    }

    private applyAxis(event: GamepadAxisEvent): void {
        const state = this.connectedPadOrUndefined(event.pad);
        if (state === undefined || !isIndexBelow(event.axis, GAMEPAD_AXIS_SLOT_COUNT)) return;
        if (!state.layoutApplied || isTiltAxis(event.axis)) {
            state.axes[event.axis] = event.value;
            return;
        }
        const axis = state.standardAxisOfRaw[event.axis];
        if (axis !== UNMAPPED_INDEX) state.axes[axis] = event.value * state.axisSignOfRaw[event.axis];
    }

    private pressButton(state: PadState, button: number): void {
        state.held[button] = FLAG_SET;
        state.pressed[button] = FLAG_SET;
        this.anyHolderCounts[button]++;
        this.transitionsToClear = true;
        this.refreshAnyTransition(button);
    }

    private releaseButton(state: PadState, button: number): void {
        state.held[button] = FLAG_CLEAR;
        state.released[button] = FLAG_SET;
        this.anyHolderCounts[button]--;
        this.transitionsToClear = true;
        this.refreshAnyTransition(button);
    }

    private refreshAnyTransition(button: number): void {
        const nowHeld = this.anyHolderCounts[button] > NO_HOLDERS ? FLAG_SET : FLAG_CLEAR;
        if (nowHeld === this.anyHeld[button]) return;
        this.anyHeld[button] = nowHeld;
        if (nowHeld === FLAG_SET) this.anyPressed[button] = FLAG_SET;
        else this.anyReleased[button] = FLAG_SET;
    }

    private releaseAndZero(state: PadState): void {
        for (let button = 0; button < CHROMIUM_GAMEPAD_BUTTON_LIMIT; button++) {
            if (state.held[button] === FLAG_SET) this.releaseButton(state, button);
        }
        state.values.fill(NEUTRAL);
        state.axes.fill(NEUTRAL);
    }

    private releaseEveryPad(): void {
        for (let i = 0; i < this.pads.length; i++) {
            const state = this.pads[i];
            if (state !== undefined && state.connected) this.releaseAndZero(state);
        }
    }
}
