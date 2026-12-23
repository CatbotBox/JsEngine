import {Component, System, Unchanged} from "@jsengine/engine/core";
import {quittingOffered} from "@jsengine/engine/hostWindow";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UiText} from "@jsengine/engine/ui";
import {MARBLE_CATEGORY} from "./components";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";
import type {ControlHints, HintText} from "../generated/config";

export const ControlHintKind = {
    Help: "help",
    Pause: "pause",
    Results: "results",
    Settings: "settings",
    Title: "title",
    Levels: "levels",
    Records: "records",
    Marathons: "marathons",
    Panel: "panel",
    Interstitial: "interstitial",
    Ending: "ending",
    Attract: "attract",
} as const;

export type ControlHintKind = typeof ControlHintKind[keyof typeof ControlHintKind];

export class ControlHint extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public hint: ControlHintKind = ControlHintKind.Help;
}

const HINT_ROWS = {read: {hint: ControlHint}, write: {label: UiText}};
const NO_HINT = "";
const WITH_DISABLED = {includeDisabled: true} as const;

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

export class MarbleControlHintSystem extends System {
    private readonly _labels = this.createEntityQuery([ControlHint, UiText]);
    private _hints!: ControlHints;
    private _device: InputDevice = InputDevice.Keyboard;
    private _playLive = false;
    private _inBrowser = false;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireAnyForUpdate(this._labels);
    }

    onUpdate(): void {
        this._hints = this.world.resources.get(MarbleConfig).hints;
        this._device = lastInputDeviceOf(this.world);
        this._inBrowser = !quittingOffered(this.world);
        const state = this.world.resources.tryGet(MarbleState);
        this._playLive = state !== undefined && state.phase === MarblePhase.Playing && !state.paused;
        this._labels.stream(HINT_ROWS, WITH_DISABLED).consume(this.showHint);
    }

    private hintOf(kind: ControlHintKind): HintText {
        return kind === ControlHintKind.Title && this._inBrowser ? this._hints.titleInBrowser : this._hints[kind];
    }

    private readonly showHint = ({hint, label}: {hint: Readonly<Pick<ControlHint, "hint">>; label: UiText}): typeof Unchanged | undefined => {
        const text = hint.hint === ControlHintKind.Help && !this._playLive ? NO_HINT : hintTextFor(this.hintOf(hint.hint), this._device);
        if (label.text === text) return Unchanged;
        label.text = text;
        return undefined;
    };
}
