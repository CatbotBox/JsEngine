import type {GamepadCommand} from "../../engine/input/gamepadCommandDecoding";
import {ANY_PAD, GAMEPAD_SLOT_LIMIT} from "../../engine/input/inputEvent";
import type {GamepadNavigator, GamepadSource} from "./gamepadSource";

export interface GamepadRumbleEffect {
    readonly duration: number;
    readonly strongMagnitude: number;
    readonly weakMagnitude: number;
}

export interface GamepadHapticActuator {
    playEffect?(type: typeof DUAL_RUMBLE_EFFECT, params: GamepadRumbleEffect): Promise<unknown> | undefined;
    reset?(): Promise<unknown> | undefined;
}

export interface GamepadPollIntervalTarget {
    setPollIntervalMs(ms: number): void;
}

export const DUAL_RUMBLE_EFFECT = "dual-rumble";
export const CHROMIUM_MAX_RUMBLE_DURATION_MS = 5000;

const STOP_DURATION_MS = 0;

function ignoreRejection(): void {
}

function quietly(result: Promise<unknown> | undefined): void {
    result?.catch(ignoreRejection);
}

function rumblePad(source: GamepadSource, durationMs: number, strongMagnitude: number, weakMagnitude: number): void {
    const actuator = source.vibrationActuator;
    if (actuator === undefined || actuator === null) return;
    if (durationMs <= STOP_DURATION_MS) {
        if (actuator.reset !== undefined) quietly(actuator.reset());
        return;
    }
    if (actuator.playEffect === undefined) return;
    const duration = Math.min(durationMs, CHROMIUM_MAX_RUMBLE_DURATION_MS);
    quietly(actuator.playEffect(DUAL_RUMBLE_EFFECT, {duration, strongMagnitude, weakMagnitude}));
}

function rumble(navigator: GamepadNavigator, pad: number, durationMs: number, strongMagnitude: number, weakMagnitude: number): void {
    const gamepads = navigator.getGamepads?.();
    if (gamepads === undefined) return;
    const count = Math.min(gamepads.length, GAMEPAD_SLOT_LIMIT);
    for (let slot = 0; slot < count; slot++) {
        if (pad !== ANY_PAD && slot !== pad) continue;
        const source = gamepads[slot];
        if (source !== null && source !== undefined && source.connected) rumblePad(source, durationMs, strongMagnitude, weakMagnitude);
    }
}

export function playGamepadCommand(command: GamepadCommand, navigator: GamepadNavigator, poller: GamepadPollIntervalTarget): void {
    switch (command.kind) {
        case "rumble":
            rumble(navigator, command.pad, command.durationMs, command.strongMagnitude, command.weakMagnitude);
            return;
        case "setPollInterval":
            poller.setPollIntervalMs(command.ms);
            return;
    }
}
