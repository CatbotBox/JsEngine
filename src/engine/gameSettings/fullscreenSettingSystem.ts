import {BeforeTranslationSystemGroup, NetworkRoles, System} from "../core";
import type {SystemCtor} from "../core";
import {HostWindow} from "../hostWindow/hostWindow";
import {changeSetting, GameSettings, settingValueOf, writeUnsavedSetting} from "./gameSettings";
import {SettingKind} from "./settingComponents";
import {SettingRowsSystem} from "./settingRowsSystem";

export class FullscreenSettingSystem extends System {
    private _requested: boolean | undefined;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SettingRowsSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(GameSettings);
    }

    onUpdate(): void {
        for (const {field, kind} of this.world.resources.get(GameSettings).rows.values()) {
            if (kind === SettingKind.Fullscreen) this.follow(field, this.world.resources.getOrCreate(HostWindow));
        }
    }

    private follow(field: string, hostWindow: HostWindow): void {
        const needsPlayerAction = hostWindow.fullscreenNeedsPlayerAction, wanted = settingValueOf(this.world, field) === true;
        if (!hostWindow.fullscreenSwitchable) {
            if (needsPlayerAction && wanted !== hostWindow.fullscreen) writeUnsavedSetting(this.world, field, hostWindow.fullscreen);
            return;
        }
        const hostDecided = hostWindow.fullscreenChanged || (needsPlayerAction && hostWindow.fullscreenRefused);
        if (hostDecided && hostWindow.fullscreen !== wanted) {
            this._requested = hostWindow.fullscreen;
            changeSetting(this.world, field, hostWindow.fullscreen);
        } else if (wanted !== this._requested) this.request(field, hostWindow, wanted);
    }

    private request(field: string, hostWindow: HostWindow, wanted: boolean): void {
        const atLaunch = this._requested === undefined, needsPlayerAction = hostWindow.fullscreenNeedsPlayerAction;
        const playerChose = !atLaunch && this.world.resources.get(GameSettings).saved.get(field) === wanted;
        this._requested = needsPlayerAction && !playerChose ? hostWindow.fullscreen : wanted;
        if (this._requested !== wanted) writeUnsavedSetting(this.world, field, this._requested);
        const alreadyShown = this._requested === hostWindow.fullscreen && (atLaunch || needsPlayerAction);
        if (!alreadyShown) hostWindow.requestFullscreen(this._requested);
    }
}
