import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {resetGameSettings, SettingRowsSystem} from "@jsengine/engine/gameSettings";
import {requirePrefab} from "@jsengine/engine/scene";
import {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig} from "../../../generated/resources";
import {TANKS_CONFIG_FILE} from "../../session";
import {TanksMenuAction, TanksMenuButton} from "../menu/menuComponents";
import {MenuPage} from "../menu/menuPage";
import {CONTROLS_PAGE} from "../controls/controlsPage";
import {TanksPauseMenuSystem} from "../pause/pauseMenuSystem";
import {TanksTitleMenuSystem} from "../title/titleMenuSystem";
import {TanksRecordsMenuSystem} from "../records/recordsMenuSystem";
import {SETTINGS_PREFAB_FIELD, TanksSettingsMenuState} from "./settingsMenu";

export class TanksSettingsMenuSystem extends System {
    private readonly _menu = new GameMenu(this, TanksMenuButton);
    private readonly _controls = new MenuPage(this, CONTROLS_PAGE);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksPauseMenuSystem, TanksTitleMenuSystem, TanksRecordsMenuSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SettingRowsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        const state = this.world.resources.getOrCreate(TanksSettingsMenuState);
        if (!state.open) this.close();
        else if (!this._menu.isOpen) this._menu.openOver(requirePrefab(this.world.resources.get(TanksConfig).menu.settingsPrefab, SETTINGS_PREFAB_FIELD, TANKS_CONFIG_FILE));
        else if (this._controls.isOpen) this._controls.run();
        else this.run(state);
    }

    private run(state: TanksSettingsMenuState): void {
        switch (this._menu.run(TanksMenuAction.CloseSettings)) {
            case TanksMenuAction.ResetSettings:
                resetGameSettings(this.world);
                return;
            case TanksMenuAction.Controls:
                this._controls.open();
                return;
            case TanksMenuAction.CloseSettings:
                state.open = false;
                this.close();
                return;
        }
    }

    private close(): void {
        this._controls.close();
        this._menu.close();
    }
}
