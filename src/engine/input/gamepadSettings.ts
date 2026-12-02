import {Resource} from "../core/resource";

export const DEFAULT_STICK_DEADZONE_FRACTION = 0.2;
export const DEFAULT_TRIGGER_DEADZONE_FRACTION = 0.1;
export const DEFAULT_STICK_REPEAT_DELAY_MS = 400;
export const DEFAULT_STICK_REPEAT_INTERVAL_MS = 80;

const HTML_NESTED_TIMER_MINIMUM_DELAY_MS = 4;
export const MIN_GAMEPAD_POLL_INTERVAL_MS = HTML_NESTED_TIMER_MINIMUM_DELAY_MS;
export const DEFAULT_GAMEPAD_POLL_INTERVAL_MS = MIN_GAMEPAD_POLL_INTERVAL_MS;

export function effectiveGamepadPollIntervalMs(requestedMs: number | undefined): number {
    if (requestedMs === undefined || !Number.isFinite(requestedMs) || requestedMs < MIN_GAMEPAD_POLL_INTERVAL_MS) return DEFAULT_GAMEPAD_POLL_INTERVAL_MS;
    return requestedMs;
}

export class GamepadSettings extends Resource {
    public stickDeadzone = DEFAULT_STICK_DEADZONE_FRACTION;
    public triggerDeadzone = DEFAULT_TRIGGER_DEADZONE_FRACTION;
    public stickRepeatDelayMs = DEFAULT_STICK_REPEAT_DELAY_MS;
    public stickRepeatIntervalMs = DEFAULT_STICK_REPEAT_INTERVAL_MS;
    public pollIntervalMs = DEFAULT_GAMEPAD_POLL_INTERVAL_MS;
}
