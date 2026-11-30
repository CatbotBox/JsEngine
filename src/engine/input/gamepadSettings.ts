import {Resource} from "../core/resource";

export const DEFAULT_STICK_DEADZONE_FRACTION = 0.2;
export const DEFAULT_TRIGGER_DEADZONE_FRACTION = 0.1;
export const DEFAULT_STICK_REPEAT_DELAY_MS = 400;
export const DEFAULT_STICK_REPEAT_INTERVAL_MS = 80;

export class GamepadSettings extends Resource {
    public stickDeadzone = DEFAULT_STICK_DEADZONE_FRACTION;
    public triggerDeadzone = DEFAULT_TRIGGER_DEADZONE_FRACTION;
    public stickRepeatDelayMs = DEFAULT_STICK_REPEAT_DELAY_MS;
    public stickRepeatIntervalMs = DEFAULT_STICK_REPEAT_INTERVAL_MS;
}
