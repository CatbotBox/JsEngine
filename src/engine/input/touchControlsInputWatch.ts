import type {GamepadSettings} from "./gamepadSettings";
import type {InputEvent} from "./inputEvent";
import {PointerKind} from "./inputEvent";
import {applyInputEvent, InputDevice, LastInputDevice} from "./lastInputDevice";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";

function showsTouchControls(event: InputEvent): boolean {
    return event.type === "gamepadConnected" && event.pad === TOUCH_CONTROLS_PAD;
}

function isNonTouchPointerDown(event: InputEvent): boolean {
    return event.type === "pointerDown" && event.pointerKind !== PointerKind.Touch;
}

export class TouchControlsInputWatch {
    private readonly last = new LastInputDevice();
    private switchedSinceTaken = false;

    public get device(): InputDevice {
        return this.last.device;
    }

    public watch(event: InputEvent, settings: GamepadSettings): void {
        if (showsTouchControls(event)) {
            this.last.device = InputDevice.Touch;
            return;
        }
        if (isNonTouchPointerDown(event)) return;
        const before = this.last.device;
        applyInputEvent(this.last, event, settings);
        if (before === InputDevice.Touch && this.last.device !== InputDevice.Touch) this.switchedSinceTaken = true;
    }

    public takeSwitchedFromTouch(): boolean {
        const switched = this.switchedSinceTaken && this.last.device !== InputDevice.Touch;
        this.switchedSinceTaken = false;
        return switched;
    }
}
