import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import {UiFocus} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksConfig} from "../../../generated/config";
import {TANKS_CONFIG_FILE} from "../../session";
import {ControlHintValues} from "../../hud/controlHints";
import {HudTextMemo} from "../../hud/uiTexts";
import {TanksMenuAction, TanksMenuHint} from "../menu/menuComponents";
import {MenuNavigator} from "../menu/menuNavigator";
import {destroyMenuEntities, showMenuText, spawnMenuPrefab} from "../menu/spawnedMenus";
import {TanksPauseMenuSystem} from "../pause/pauseMenuSystem";
import {TanksTitleMenuSystem} from "../title/titleMenuSystem";
import {TanksRecordsMenuSystem} from "../records/recordsMenuSystem";
import {forgetSettings} from "./savedSettings";
import {SettingWidgets} from "./settingWidgets";
import {TanksSettingsMenuState} from "./settingsMenu";

const SETTINGS_PREFAB_FIELD = "TanksConfig.menu.settingsPrefab";
const STEP_UP = 1;
const STEP_DOWN = -1;
const NO_STEP = 0;
const SHOWN = true;
const HIDDEN = false;

export class TanksSettingsMenuSystem extends System {
    private readonly _menu = new MenuNavigator();
    private readonly _hints = new ControlHintValues();
    private readonly _hintText = new HudTextMemo();
    private _actions!: ProjectInputActions;
    private _widgets!: SettingWidgets;
    private _open = false;
    private _hiddenPanel: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksPauseMenuSystem, TanksTitleMenuSystem, TanksRecordsMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._actions = projectInputActionsOf(this.world);
        this._widgets = new SettingWidgets(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.getOrCreate(TanksSettingsMenuState);
        if (state.open && !this.world.entityManager.exists(state.returnPanel)) state.open = false;
        if (!state.open) {
            this.close();
            return;
        }
        if (!this._open) {
            this.open(state.returnPanel);
            return;
        }
        const input = this.world.resources.get(Input);
        if (input.actionPressed(this._actions.menuBack) || input.actionPressed(this._actions.pause)) {
            state.open = false;
            this.close();
            return;
        }
        this._widgets.applyChanges();
        if (this.runAction(this._menu.chosenAction(this.world, input, this._actions))) {
            state.open = false;
            this.close();
            return;
        }
        const step = input.actionPressed(this._actions.navigateLeft) ? STEP_DOWN : input.actionPressed(this._actions.navigateRight) ? STEP_UP : NO_STEP;
        if (step !== NO_STEP) this._widgets.adjust(this.focused(), step);
        this._widgets.refresh();
        const hud = this.world.resources.get(TanksConfig).hud;
        showMenuText(this.world, this._menu.spawnedEntities, TanksMenuHint, this._hintText.formatted(hud.settingsHintFormat, this._hints.of(this.world)), hud.dimTextRgb);
    }

    private open(returnPanel: Entity): void {
        const spawned = spawnMenuPrefab(this.world, this.world.resources.get(TanksConfig).menu.settingsPrefab, SETTINGS_PREFAB_FIELD);
        this._menu.bind(spawned.root, spawned.entities, TanksMenuAction.Setting);
        this._open = true;
        this._hiddenPanel = returnPanel;
        commandBufferOf(this.world).setEnabledState(returnPanel, HIDDEN);
    }

    private close(): void {
        if (!this._open) return;
        destroyMenuEntities(this.world, this._menu.spawnedEntities);
        this._menu.unbind();
        this._widgets.forget();
        if (this.world.entityManager.exists(this._hiddenPanel)) commandBufferOf(this.world).setEnabledState(this._hiddenPanel, SHOWN);
        this._hiddenPanel = NULL_ENTITY;
        this._open = false;
    }

    private runAction(action: TanksMenuAction | undefined): boolean {
        switch (action) {
            case TanksMenuAction.Setting:
                this._widgets.toggle(this.focused());
                return false;
            case TanksMenuAction.ResetSettings:
                this.resetSettings();
                return false;
            case TanksMenuAction.CloseSettings:
                return true;
            default:
                return false;
        }
    }

    private focused(): Entity {
        return this.world.resources.getOrCreate(UiFocus).focused;
    }

    private resetSettings(): void {
        const path = dataAssetPathOf(this.world.resources.get(TanksConfig));
        if (path === undefined || this.world.resources.get(DataAssets).reload(path) === undefined) {
            throw new Error(`TanksConfig has no asset values to reset to: load it from ${TANKS_CONFIG_FILE} through "resources" in jsengine.project.json`);
        }
        forgetSettings(this.world);
    }
}
