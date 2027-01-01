import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {SettingRow, SettingRowsSystem} from "@jsengine/engine/gameSettings";
import {requirePrefab} from "@jsengine/engine/scene";
import {showUiNode} from "@jsengine/engine/ui";
import {GameMenu, MenuAxis} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarbleSettings, MarbleState} from "../generated/resources";
import {MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {MarblePauseSystem} from "./pauseMenu";
import {loadedSettingsOf, SETTINGS_PREFAB_FIELD} from "./loadedSettings";
import {forgetSeenTips, resetProgress} from "./progress";
import {MarbleResultsSystem} from "./resultsPanel";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {SettingsNotice} from "./settingsComponents";
import {MarbleTitleSystem} from "./titleMenu";
import {uiSizeWorksOn} from "./uiSize";

const RESET_CONFIRM_PREFAB_FIELD = "MarbleConfig.resetConfirmPrefab";
const UI_SIZE_FIELD = "uiSizePercent";
const SHOWN = true;

export class MarbleSettingsMenuSystem extends System {
    private readonly _menu = new GameMenu(this, MarbleMenuButton);
    private readonly _confirm = new GameMenu(this, MarbleMenuButton, MenuAxis.Both);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem, MarblePauseSystem, MarbleResultsSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SettingRowsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireResourceForUpdate(MarbleSettings);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), config = this.world.resources.get(MarbleConfig);
        loadedSettingsOf(this.world);
        if (!this._menu.isOpen) {
            if (state.settingsOpen) this._menu.openOver(requirePrefab(config.settingsPrefab, SETTINGS_PREFAB_FIELD, MARBLE_CONFIG_FILE));
        } else if (!state.settingsOpen) this.close(state);
        else if (this._confirm.isOpen) this.answerConfirm(config);
        else if (this._menu.isSpawned) this.run(state, config);
    }

    private run(state: MarbleState, config: MarbleConfig): void {
        const uiSizeRow = this._menu.entities.find(entity => this.entityManager.getComponent<SettingRow>(entity, SettingRow)?.field === UI_SIZE_FIELD);
        if (uiSizeRow !== undefined) showUiNode(this.world, uiSizeRow, uiSizeWorksOn(this.world));
        switch (this._menu.run(MarbleMenuAction.CloseSettings)) {
            case MarbleMenuAction.ResetProgress:
                this._confirm.openOver(requirePrefab(config.resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, MARBLE_CONFIG_FILE), MarbleMenuAction.CancelReset);
                return;
            case MarbleMenuAction.ShowTipsAgain:
                forgetSeenTips(this.world);
                this.notice(config.settingsTexts.tipsResetText);
                return;
            case MarbleMenuAction.CloseSettings:
                this.close(state);
                return;
        }
    }

    private answerConfirm(config: MarbleConfig): void {
        const answer = this._confirm.run(MarbleMenuAction.CancelReset);
        if (answer === undefined) return;
        this._confirm.close();
        if (answer !== MarbleMenuAction.ConfirmReset) return;
        resetProgress(this.world);
        this.notice(config.settingsTexts.progressResetText);
    }

    private notice(text: string): void {
        this._menu.write(SettingsNotice, text);
        this._menu.show(SettingsNotice, SHOWN);
    }

    private close(state: MarbleState): void {
        this._confirm.close();
        this._menu.close();
        state.settingsOpen = false;
    }
}
