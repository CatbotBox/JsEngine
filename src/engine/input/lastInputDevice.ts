import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {GamepadSettings} from "./gamepadSettings";
import type {InputEvent, PointerSource} from "./inputEvent";
import {PointerKind} from "./inputEvent";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";

export const InputDevice = {
    Keyboard: "keyboard",
    Gamepad: "gamepad",
    Touch: "touch",
} as const;

export type InputDevice = typeof InputDevice[keyof typeof InputDevice];

const POINTER_MOVE_THRESHOLD_UNITS = 1;

export class LastInputDevice extends Resource {
    public device: InputDevice = InputDevice.Keyboard;
    public pointerAnchorX: number | undefined = undefined;
    public pointerAnchorY: number | undefined = undefined;
}

export function lastInputDeviceOf(world: World): InputDevice {
    return world.resources.tryGet(LastInputDevice)?.device ?? InputDevice.Keyboard;
}

function anchorPointer(last: LastInputDevice, x: number, y: number): void {
    last.pointerAnchorX = x;
    last.pointerAnchorY = y;
}

function pointerMovedFar(last: LastInputDevice, x: number, y: number): boolean {
    if (last.pointerAnchorX === undefined || last.pointerAnchorY === undefined) return false;
    return Math.hypot(x - last.pointerAnchorX, y - last.pointerAnchorY) >= POINTER_MOVE_THRESHOLD_UNITS;
}

function pointerDeviceOf(event: PointerSource): InputDevice {
    return event.pointerKind === PointerKind.Touch ? InputDevice.Touch : InputDevice.Keyboard;
}

function padDeviceOf(pad: number): InputDevice {
    return pad === TOUCH_CONTROLS_PAD ? InputDevice.Touch : InputDevice.Gamepad;
}

export function applyInputEvent(last: LastInputDevice, event: InputEvent, settings: GamepadSettings): void {
    switch (event.type) {
        case "keyDown":
            last.device = InputDevice.Keyboard;
            return;
        case "pointerDown":
            last.device = pointerDeviceOf(event);
            anchorPointer(last, event.x, event.y);
            return;
        case "pointerMove": {
            const device = pointerDeviceOf(event);
            if (device === InputDevice.Keyboard && last.device !== InputDevice.Keyboard && !pointerMovedFar(last, event.x, event.y)) {
                if (last.pointerAnchorX === undefined) anchorPointer(last, event.x, event.y);
                return;
            }
            last.device = device;
            anchorPointer(last, event.x, event.y);
            return;
        }
        case "gamepadButton":
            if (event.pressed || event.value > settings.triggerDeadzone) last.device = padDeviceOf(event.pad);
            return;
        case "gamepadAxis":
            if (Math.abs(event.value) > settings.stickDeadzone) last.device = padDeviceOf(event.pad);
            return;
        case "gamepadConnected":
            if (event.pad === TOUCH_CONTROLS_PAD) last.device = InputDevice.Touch;
            return;
        default:
            return;
    }
}
