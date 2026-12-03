import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";
import {SwarmConfig} from "../../../generated/config";
import {rememberSetting} from "./savedSettings";
import {SwarmSettingsMenuSystem} from "./settingsMenu";

export const FULLSCREEN_SETTING_FIELD = "fullscreen";

export class SwarmFullscreenSystem extends System {
    private _requested: boolean | undefined = undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const hostWindow = this.world.resources.getOrCreate(HostWindow);
        if (!hostWindow.fullscreenSwitchable) return;
        const config = this.world.resources.get(SwarmConfig);
        if (hostWindow.fullscreenChanged && hostWindow.fullscreen !== config.fullscreen) {
            config.fullscreen = hostWindow.fullscreen;
            this._requested = config.fullscreen;
            rememberSetting(this.world, FULLSCREEN_SETTING_FIELD, config.fullscreen);
            return;
        }
        if (config.fullscreen === this._requested) return;
        this._requested = config.fullscreen;
        hostWindow.requestFullscreen(config.fullscreen);
    }
}
