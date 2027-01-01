import {BeforeTranslationSystemGroup, NetworkRoles, System} from "../core";
import type {SystemCtor} from "../core";
import {HostWindow} from "../hostWindow/hostWindow";
import {GameSettings, settingValueOf} from "./gameSettings";
import {SettingKind} from "./settingComponents";
import {SettingRowsSystem} from "./settingRowsSystem";

export class KeepScreenOnSettingSystem extends System {
    private _applied: boolean | undefined;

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
            if (kind === SettingKind.KeepScreenOn) this.follow(settingValueOf(this.world, field) === true);
        }
    }

    private follow(wanted: boolean): void {
        if (wanted === this._applied) return;
        this._applied = wanted;
        this.world.resources.getOrCreate(HostWindow).requestKeepScreenOn(wanted);
    }
}
