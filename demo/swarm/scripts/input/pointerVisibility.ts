import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";
import {GamepadSettings, Input} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {SwarmPhase, SwarmState} from "../../generated/config";
import {SwarmPauseMenu} from "../ui/pause/pauseComponents";
import {SwarmSettingsMenu} from "../ui/settings/settingsComponents";
import {SwarmCoopMenu} from "../ui/coop/coopComponents";
import {LastInputDeviceSystem} from "./inputDevice";

function pointerActivityOf(event: InputEvent, settings: GamepadSettings): boolean | undefined {
    switch (event.type) {
        case "pointerMove":
        case "pointerDown":
        case "wheel":
            return true;
        case "keyDown":
            return false;
        case "gamepadButton":
            return event.pressed || event.value > settings.triggerDeadzone ? false : undefined;
        case "gamepadAxis":
            return Math.abs(event.value) > settings.stickDeadzone ? false : undefined;
        default:
            return undefined;
    }
}

export class SwarmPointerVisibilitySystem extends System {
    private _pauseMenus = this.createEntityQuery([SwarmPauseMenu]);
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _coopMenus = this.createEntityQuery([SwarmCoopMenu]);
    private readonly _defaultSettings = new GamepadSettings();
    private _pointerInUse = true;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [LastInputDeviceSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Input);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const settings = resources.tryGet(GamepadSettings) ?? this._defaultSettings;
        const events = resources.get(Input).events;
        for (let i = 0; i < events.length; i++) this._pointerInUse = pointerActivityOf(events[i], settings) ?? this._pointerInUse;
        resources.getOrCreate(HostWindow).hidePointer(this.inPlay() && !this._pointerInUse);
    }

    private inPlay(): boolean {
        const state = this.world.resources.tryGet(SwarmState);
        if (state === undefined || state.phase !== SwarmPhase.Playing || state.paused) return false;
        return !this._pauseMenus.hasEntity() && !this._settingsMenus.hasEntity() && !this._coopMenus.hasEntity();
    }
}
