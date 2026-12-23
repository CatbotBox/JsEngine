import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {reloadDataAsset, requirePrefab} from "@jsengine/engine/scene";
import {UiFocus} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig} from "../../../generated/config";
import {TANKS_CONFIG_FILE} from "../../session";
import {ControlHintValues} from "../../hud/controlHints";
import {HudTextMemo} from "../../hud/uiTexts";
import {TanksMenuAction, TanksMenuButton, TanksMenuHint} from "../menu/menuComponents";
import {MenuPage} from "../menu/menuPage";
import {CONTROLS_PAGE} from "../controls/controlsPage";
import {TanksPauseMenuSystem} from "../pause/pauseMenuSystem";
import {TanksTitleMenuSystem} from "../title/titleMenuSystem";
import {TanksRecordsMenuSystem} from "../records/recordsMenuSystem";
import {FullscreenRow} from "./fullscreenRow";
import {forgetSettings} from "./savedSettings";
import {SettingWidgets} from "./settingWidgets";
import {TanksSettingsMenuState} from "./settingsMenu";

const SETTINGS_PREFAB_FIELD = "TanksConfig.menu.settingsPrefab";
const STEP_UP = 1;
const STEP_DOWN = -1;
const NO_STEP = 0;

export class TanksSettingsMenuSystem extends System {
    private readonly _menu = new GameMenu(this.world, TanksMenuButton);
    private readonly _hints = new ControlHintValues();
    private readonly _hintText = new HudTextMemo();
    private readonly _controls = new MenuPage(this.world, CONTROLS_PAGE);
    private _actions!: ProjectInputActions;
    private _widgets!: SettingWidgets;
    private _fullscreen!: FullscreenRow;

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
        this._fullscreen = new FullscreenRow(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.getOrCreate(TanksSettingsMenuState);
        if (!state.open) {
            this.close();
            return;
        }
        if (!this._menu.isOpen) {
            this.open();
            return;
        }
        if (this._controls.isOpen) this._controls.run();
        else this.runSettings(this.world.resources.get(Input), state);
    }

    private runSettings(input: Input, state: TanksSettingsMenuState): void {
        const dragged = this._widgets.appliesChanges(), switched = this._fullscreen.togglesByClick(), action = this._menu.run(TanksMenuAction.CloseSettings);
        const toggled = this.toggles(action);
        if (this.runAction(action)) {
            state.open = false;
            this.close();
            return;
        }
        const step = input.actionPressed(this._actions.navigateLeft) ? STEP_DOWN : input.actionPressed(this._actions.navigateRight) ? STEP_UP : NO_STEP;
        const stepped = step !== NO_STEP && this.steps(step);
        if (dragged || switched || toggled || stepped) cueMenu(this.world, MenuCue.Move);
        this._widgets.refresh();
        this._fullscreen.refresh(this._menu);
        const hud = this.world.resources.get(TanksConfig).hud;
        this._menu.write(TanksMenuHint, this._hintText.formatted(hud.settingsHintFormat, this._hints.of(this.world)), TextColor.packedRgb(hud.dimTextRgb));
    }

    private open(): void {
        this._menu.openOver(requirePrefab(this.world.resources.get(TanksConfig).menu.settingsPrefab, SETTINGS_PREFAB_FIELD, TANKS_CONFIG_FILE));
    }

    private close(): void {
        if (!this._menu.isOpen) return;
        this._controls.close();
        this._menu.close();
        this._widgets.forget();
    }

    private toggles(action: TanksMenuAction | undefined): boolean {
        if (action === TanksMenuAction.Fullscreen) return this._fullscreen.toggles();
        return action === TanksMenuAction.Setting && this._widgets.toggles(this.focused());
    }

    private steps(step: number): boolean {
        if (this._menu.focusedAction() === TanksMenuAction.Fullscreen) return this._fullscreen.switchesTo(step === STEP_UP);
        return this._widgets.adjusts(this.focused(), step);
    }

    private runAction(action: TanksMenuAction | undefined): boolean {
        switch (action) {
            case TanksMenuAction.ResetSettings:
                this.resetSettings();
                return false;
            case TanksMenuAction.Controls:
                this._controls.open();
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
        reloadDataAsset(this.world, this.world.resources.get(TanksConfig));
        forgetSettings(this.world);
    }
}
