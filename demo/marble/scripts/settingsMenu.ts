import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {actionSteps} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import {UiText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuAxis, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarbleSettings, MarbleState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {MarblePauseSystem} from "./pauseMenu";
import {forgetSeenTips, resetProgress} from "./progress";
import {MarbleResultsSystem} from "./resultsPanel";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {SettingValue} from "./settingsComponents";
import {hideUnavailableRows, NO_NOTICE, SettingsDisplay, showNotice} from "./settingsDisplay";
import {adjustFocusedSetting, applySettingChanges, flipFocusedSetting, SettingAdjustment} from "./settingsInput";
import {MarbleTitleSystem} from "./titleMenu";

const SETTINGS_PREFAB_FIELD = "MarbleConfig.settingsPrefab";
const RESET_CONFIRM_PREFAB_FIELD = "MarbleConfig.resetConfirmPrefab";
const NO_STEPS = 0;

export class MarbleSettingsMenuSystem extends System {
    private readonly _menu = new GameMenu(this.world, MarbleMenuButton);
    private readonly _confirm = new GameMenu(this.world, MarbleMenuButton, MenuAxis.Both);
    private readonly _display = new SettingsDisplay(this.createEntityQuery([SettingValue, UiText]));
    private _actions!: ProjectInputActions;
    private _rowsPending = false;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem, MarblePauseSystem, MarbleResultsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireResourceForUpdate(MarbleSettings);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState);
        if (!this._menu.isOpen) {
            if (state.settingsOpen) this.open();
            return;
        }
        if (!state.settingsOpen) this.close(state);
        else if (!this._menu.isSpawned) return;
        else if (this._rowsPending) this.prepareRows();
        else if (this._confirm.isOpen) this.answerConfirm();
        else this.runMenu(state);
        if (this._menu.isOpen) this._display.refresh(this.world);
    }

    private open(): void {
        this._menu.openOver(requirePrefab(this.world.resources.get(MarbleConfig).settingsPrefab, SETTINGS_PREFAB_FIELD, MARBLE_CONFIG_FILE));
        this._rowsPending = true;
        this._display.forget();
    }

    private prepareRows(): void {
        hideUnavailableRows(this.world, this._menu.entities);
        showNotice(this.world, this._menu.entities, NO_NOTICE);
        this._rowsPending = false;
    }

    private close(state: MarbleState): void {
        this._confirm.close();
        this._menu.close();
        state.settingsOpen = false;
    }

    private runMenu(state: MarbleState): void {
        const actions = this._actions;
        if (applySettingChanges(this.world)) cueMenu(this.world, MenuCue.Move);
        const chosen = this._menu.run(MarbleMenuAction.CloseSettings);
        if (chosen === MarbleMenuAction.AdjustSetting) this.flip();
        else if (chosen === MarbleMenuAction.ResetProgress) this.openConfirm();
        else if (chosen === MarbleMenuAction.ShowTipsAgain) this.showTipsAgain();
        else if (chosen === MarbleMenuAction.CloseSettings) this.close(state);
        const steps = actionSteps(this.world, actions.navigateRight) - actionSteps(this.world, actions.navigateLeft);
        if (chosen === undefined && steps !== NO_STEPS) this.adjust(steps);
    }

    private flip(): void {
        if (flipFocusedSetting(this.world)) cueMenu(this.world, MenuCue.Confirm);
    }

    private showTipsAgain(): void {
        forgetSeenTips(this.world);
        showNotice(this.world, this._menu.entities, this.world.resources.get(MarbleConfig).settingsTexts.tipsResetText);
    }

    private openConfirm(): void {
        this._confirm.openOver(requirePrefab(this.world.resources.get(MarbleConfig).resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, MARBLE_CONFIG_FILE), MarbleMenuAction.CancelReset);
    }

    private adjust(steps: number): void {
        const adjustment = adjustFocusedSetting(this.world, steps);
        if (adjustment === SettingAdjustment.Changed) cueMenu(this.world, MenuCue.Move);
        else if (adjustment === SettingAdjustment.AtLimit) cueMenu(this.world, MenuCue.Denied);
    }

    private answerConfirm(): void {
        const answer = this._confirm.run(MarbleMenuAction.CancelReset);
        if (answer === undefined) return;
        this._confirm.close();
        if (answer !== MarbleMenuAction.ConfirmReset) return;
        resetProgress(this.world);
        showNotice(this.world, this._menu.entities, this.world.resources.get(MarbleConfig).settingsTexts.progressResetText);
    }
}
