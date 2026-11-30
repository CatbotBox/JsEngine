import {Resource} from "../core/resource";

export const DEFAULT_STICK_DEADZONE_FRACTION = 0.2;
export const DEFAULT_TRIGGER_DEADZONE_FRACTION = 0.1;

export class GamepadSettings extends Resource {
    public stickDeadzone = DEFAULT_STICK_DEADZONE_FRACTION;
    public triggerDeadzone = DEFAULT_TRIGGER_DEADZONE_FRACTION;
}
