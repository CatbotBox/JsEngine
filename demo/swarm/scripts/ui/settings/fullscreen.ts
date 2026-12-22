import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";
import {SwarmConfig} from "../../../generated/config";
import {swarmProgressOf} from "../../progress/progress";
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
        const config = this.world.resources.get(SwarmConfig), needsPlayerAction = hostWindow.fullscreenNeedsPlayerAction;
        if (!hostWindow.fullscreenSwitchable) {
            if (needsPlayerAction) config.fullscreen = hostWindow.fullscreen;
            return;
        }
        const hostDecided = hostWindow.fullscreenChanged || (needsPlayerAction && hostWindow.fullscreenRefused);
        if (hostDecided && hostWindow.fullscreen !== config.fullscreen) {
            config.fullscreen = hostWindow.fullscreen;
            this._requested = config.fullscreen;
            rememberSetting(this.world, FULLSCREEN_SETTING_FIELD, config.fullscreen);
            return;
        }
        if (config.fullscreen === this._requested) return;
        if (needsPlayerAction && !this.playerChose(config.fullscreen)) config.fullscreen = hostWindow.fullscreen;
        this._requested = config.fullscreen;
        if (needsPlayerAction && config.fullscreen === hostWindow.fullscreen) return;
        hostWindow.requestFullscreen(config.fullscreen);
    }

    private playerChose(fullscreen: boolean): boolean {
        return this._requested !== undefined && swarmProgressOf(this.world).settings.get(FULLSCREEN_SETTING_FIELD) === fullscreen;
    }
}
