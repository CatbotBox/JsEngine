import type {World} from "../core/world";
import {InputDevice, lastInputDeviceOf} from "./lastInputDevice";

export interface DeviceHint {
    readonly keys: string;
    readonly pad: string;
    readonly touch: string;
}

export type HintValues = Readonly<Record<string, string>>;

const NO_VALUES: HintValues = {};

export function hintTextFor(hint: DeviceHint, device: InputDevice): string {
    switch (device) {
        case InputDevice.Keyboard:
            return hint.keys;
        case InputDevice.Gamepad:
            return hint.pad;
        case InputDevice.Touch:
            return hint.touch;
    }
}

export function hintValuesFor(hints: object, device: InputDevice): HintValues {
    return Object.fromEntries(Object.entries(hints as Readonly<Record<string, DeviceHint>>).map(([name, hint]) => [name, hintTextFor(hint, device)]));
}

export class ShownHintValues {
    private _hints: object | undefined;
    private _device: InputDevice | undefined;
    private _values = NO_VALUES;

    public of(world: World, hints: object): HintValues {
        const device = lastInputDeviceOf(world);
        if (hints !== this._hints || device !== this._device) this._values = hintValuesFor(hints, device);
        this._hints = hints;
        this._device = device;
        return this._values;
    }
}
