import {INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {UiText, UiTooltip} from "@jsengine/engine/ui";
import {ShopHintKind, ShopHintText, ShopHintTooltip} from "./components";
import {quittingOffered} from "./quitting";
import {ShopSystem} from "./shopSystem";
import {ShopConfig} from "../generated/config";
import type {HintText, ShopHints} from "../generated/config";

const HINT_TEXTS = {read: {hint: ShopHintText}, write: {label: UiText}};
const HINT_TOOLTIPS = {read: {hint: ShopHintTooltip}, write: {tooltip: UiTooltip}};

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

export class ShopHintSystem extends ShopSystem {
    private readonly _texts = this.createEntityQuery([ShopHintText, UiText]);
    private readonly _tooltips = this.createEntityQuery([ShopHintTooltip, UiTooltip]);
    private _hints!: ShopHints;
    private _device: InputDevice = InputDevice.Keyboard;
    private _quittingOffered = false;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
    }

    onUpdate(): void {
        this._hints = this.world.resources.get(ShopConfig).hints;
        this._device = lastInputDeviceOf(this.world);
        this._quittingOffered = quittingOffered(this.world);
        this._texts.stream(HINT_TEXTS, INCLUDING_DISABLED).consume(this.showText);
        this._tooltips.stream(HINT_TOOLTIPS, INCLUDING_DISABLED).consume(this.showTooltip);
    }

    private shownHintOf(kind: ShopHintKind): string {
        const hint = kind === ShopHintKind.Title && !this._quittingOffered ? this._hints.titleWithoutQuit : this._hints[kind];
        return hintTextFor(hint, this._device);
    }

    private readonly showText = ({hint, label}: {hint: Readonly<Pick<ShopHintText, "hint">>; label: UiText}): typeof Unchanged | undefined => {
        const text = this.shownHintOf(hint.hint);
        if (label.text === text) return Unchanged;
        label.text = text;
        return undefined;
    };

    private readonly showTooltip = ({hint, tooltip}: {hint: Readonly<Pick<ShopHintTooltip, "hint">>; tooltip: UiTooltip}): typeof Unchanged | undefined => {
        const text = this.shownHintOf(hint.hint);
        if (tooltip.text === text) return Unchanged;
        tooltip.text = text;
        return undefined;
    };
}
