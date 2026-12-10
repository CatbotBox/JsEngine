import type {World} from "@jsengine/engine/core";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import type {HudValues} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/config";
import type {HintText, TanksControlHints} from "../../generated/config";

export function hintTextFor(hint: HintText, device: InputDevice): string {
    switch (device) {
        case InputDevice.Gamepad:
            return hint.pad;
        case InputDevice.Touch:
            return hint.touch;
        default:
            return hint.keys;
    }
}

function hintValuesFor(hints: TanksControlHints, device: InputDevice): HudValues {
    const values: Record<string, string> = {};
    for (const [action, hint] of Object.entries(hints) as [string, HintText][]) values[action] = hintTextFor(hint, device);
    return values;
}

export class ControlHintValues {
    private _hints: TanksControlHints | undefined;
    private _device: InputDevice | undefined;
    private _values: HudValues = {};

    public of(world: World): HudValues {
        const hints = world.resources.get(TanksConfig).hud.hints, device = lastInputDeviceOf(world);
        if (hints === this._hints && device === this._device) return this._values;
        this._hints = hints;
        this._device = device;
        this._values = hintValuesFor(hints, device);
        return this._values;
    }
}
