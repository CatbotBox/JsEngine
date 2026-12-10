import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiFocus, UiText, UiTreeIndex} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleSettings, MarbleState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {actionSteps, chosenMenuEntity, enabledMenuButtonOf, MenuButtonFinder, MenuStep, moveMenuFocus, navigateMenu, SpawnedMenu} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {MarblePauseSystem} from "./pauseMenu";
import {resetProgress} from "./progress";
import {backPressed, ResetAnswer, ResetConfirmDialog} from "./resetConfirm";
import {MarbleResultsSystem} from "./resultsPanel";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {SettingValue} from "./settingsComponents";
import {hideUnavailableRows, NO_NOTICE, SettingsDisplay, showNotice} from "./settingsDisplay";
import {adjustFocusedSetting, applySettingChanges, flipFocusedSetting, SettingAdjustment} from "./settingsInput";
import {MarbleTitleSystem} from "./titleMenu";

const SETTINGS_PREFAB_FIELD = "MarbleConfig.settingsPrefab";
const NO_STEPS = 0;
const HIDDEN = false;
const SHOWN = true;

export class MarbleSettingsMenuSystem extends System {
    private readonly _buttons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _finder = new MenuButtonFinder(this._buttons);
    private readonly _confirm = new ResetConfirmDialog(this._finder);
    private readonly _display = new SettingsDisplay(this.createEntityQuery([SettingValue, UiText]));
    private readonly _menu = new SpawnedMenu();
    private readonly _focusOrder: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _coveredPanel: Entity = NULL_ENTITY;
    private _returnFocus: Entity = NULL_ENTITY;
    private _rowsPending = false;
    private _focusPending = false;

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
        const state = this.world.resources.get(MarbleState), input = this.world.resources.get(Input);
        if (!this._menu.isOpen) {
            const chosen = chosenMenuEntity(this.world, input, this._actions.menuConfirm);
            if (enabledMenuButtonOf(this.world, chosen)?.action === MarbleMenuAction.OpenSettings) this.open(state, chosen);
            return;
        }
        if (!state.settingsOpen) this.close(state);
        else if (!this._menu.settle(this.world)) return;
        else if (this._rowsPending) this.prepareRows();
        else if (this._confirm.isOpen) this.answerConfirm(input);
        else this.runMenu(state, input);
        if (this._menu.isOpen) this._display.refresh(this.world);
    }

    private open(state: MarbleState, chosen: Entity): void {
        this._returnFocus = chosen;
        this._coveredPanel = this.treeRootOf(chosen);
        if (this._coveredPanel !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(this._coveredPanel, HIDDEN);
        this._menu.open(this.world, requirePrefab(this.world.resources.get(MarbleConfig).settingsPrefab, SETTINGS_PREFAB_FIELD, MARBLE_CONFIG_FILE));
        this._rowsPending = true;
        this._focusPending = true;
        this._display.forget();
        state.settingsOpen = true;
        playMenuSound(this.world, MenuSound.Confirm);
    }

    private prepareRows(): void {
        hideUnavailableRows(this.world, this._menu.entities);
        showNotice(this.world, this._menu.entities, NO_NOTICE);
        this._rowsPending = false;
    }

    private close(state: MarbleState): void {
        const entityManager = this.world.entityManager;
        this._confirm.close(this.world);
        this._menu.close(this.world);
        state.settingsOpen = false;
        if (entityManager.exists(this._coveredPanel)) commandBufferOf(this.world).setEnabledState(this._coveredPanel, SHOWN);
        if (entityManager.exists(this._returnFocus)) this.world.resources.getOrCreate(UiFocus).focus(this._returnFocus);
        this._coveredPanel = NULL_ENTITY;
        this._returnFocus = NULL_ENTITY;
        this._focusPending = false;
    }

    private runMenu(state: MarbleState, input: Input): void {
        const actions = this._actions;
        if (this._focusPending && this.focusFirstRow()) this._focusPending = false;
        if (backPressed(input, actions)) {
            playMenuSound(this.world, MenuSound.Back);
            this.close(state);
            return;
        }
        if (applySettingChanges(this.world)) playMenuSound(this.world, MenuSound.Move);
        const chosen = enabledMenuButtonOf(this.world, chosenMenuEntity(this.world, input, actions.menuConfirm))?.action;
        if (chosen === MarbleMenuAction.AdjustSetting) this.flip();
        else if (chosen === MarbleMenuAction.ResetProgress) this.openConfirm();
        else if (chosen === MarbleMenuAction.CloseSettings) this.closeWithSound(state);
        else if (input.actionPressed(actions.navigateDown)) navigateMenu(this.world, this._menu.root, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp)) navigateMenu(this.world, this._menu.root, MenuStep.Previous, this._focusOrder);
        const steps = actionSteps(this.world, input, actions.navigateRight) - actionSteps(this.world, input, actions.navigateLeft);
        if (chosen === undefined && steps !== NO_STEPS) this.adjust(steps);
    }

    private flip(): void {
        if (flipFocusedSetting(this.world)) playMenuSound(this.world, MenuSound.Confirm);
    }

    private openConfirm(): void {
        playMenuSound(this.world, MenuSound.Confirm);
        this._confirm.open(this.world);
    }

    private closeWithSound(state: MarbleState): void {
        playMenuSound(this.world, MenuSound.Back);
        this.close(state);
    }

    private adjust(steps: number): void {
        const adjustment = adjustFocusedSetting(this.world, steps);
        if (adjustment === SettingAdjustment.Changed) playMenuSound(this.world, MenuSound.Move);
        else if (adjustment === SettingAdjustment.AtLimit) playMenuSound(this.world, MenuSound.Denied);
    }

    private answerConfirm(input: Input): void {
        const answer = this._confirm.answer(this.world, input, this._actions);
        if (answer === ResetAnswer.Pending) return;
        playMenuSound(this.world, answer === ResetAnswer.Reset ? MenuSound.Confirm : MenuSound.Back);
        if (answer === ResetAnswer.Reset) {
            resetProgress(this.world);
            showNotice(this.world, this._menu.entities, this.world.resources.get(MarbleConfig).settingsTexts.progressResetText);
        }
        this._confirm.close(this.world);
        this._finder.focus(this.world, MarbleMenuAction.ResetProgress);
    }

    private focusFirstRow(): boolean {
        const focus = this.world.resources.getOrCreate(UiFocus);
        if (!this._menu.entities.includes(focus.focused)) moveMenuFocus(this.world, this._menu.root, MenuStep.Next, this._focusOrder);
        return this._menu.entities.includes(focus.focused);
    }

    private treeRootOf(entity: Entity): Entity {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        let node = tree?.indexOf(entity) ?? NOT_IN_TREE;
        if (tree === undefined || node === NOT_IN_TREE) return NULL_ENTITY;
        while (tree.parentIndex[node] !== NO_PARENT_INDEX) node = tree.parentIndex[node];
        return tree.entities[node];
    }
}
