import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";
import {loadedSettingsOf, marbleProgressOf, rememberSettings} from "./progress";
import {settingsSnapshotOf} from "./savedSettings";
import {MarbleConfig, MarbleSettings} from "../generated/config";

export class MarbleFullscreenSystem extends System {
    private _requested: boolean | undefined = undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleSettings);
    }

    onUpdate(): void {
        const hostWindow = this.world.resources.getOrCreate(HostWindow);
        if (!hostWindow.fullscreenSwitchable) return;
        const settings = loadedSettingsOf(this.world);
        const needsPlayerAction = hostWindow.fullscreenNeedsPlayerAction;
        if (needsPlayerAction && this._requested === undefined) {
            this.showHostState(settings, hostWindow.fullscreen);
            return;
        }
        const hostDecided = hostWindow.fullscreenChanged || (needsPlayerAction && hostWindow.fullscreenRefused);
        if (hostDecided && hostWindow.fullscreen !== settings.fullscreen) {
            settings.fullscreen = hostWindow.fullscreen;
            this._requested = settings.fullscreen;
            rememberSettings(this.world, settingsSnapshotOf(settings));
            return;
        }
        if (settings.fullscreen === this._requested) return;
        this._requested = settings.fullscreen;
        hostWindow.requestFullscreen(settings.fullscreen);
    }

    private showHostState(settings: MarbleSettings, fullscreen: boolean): void {
        this._requested = fullscreen;
        settings.fullscreen = fullscreen;
        marbleProgressOf(this.world).settingsRevision++;
    }
}
