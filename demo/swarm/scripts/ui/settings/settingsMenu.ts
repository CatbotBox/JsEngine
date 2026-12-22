import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {actionStepWithoutKeyDown, Input, PointerButton} from "@jsengine/engine/input";
import {DataAssets, dataAssetPathOf, PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Children} from "@jsengine/engine/translation";
import {closeUiModal, EMITS_CANCEL, modalContaining, NOT_IN_TREE, UiEvents, UiFocus, UiFocusable, UiModal, UiText, UiTreeIndex, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmPauseMenu} from "../pause/pauseComponents";
import {SwarmCoopMenu} from "../coop/coopComponents";
import {SwarmResetConfirm, SwarmSettingAction, SwarmSettingButton, SwarmSettingsMenu} from "./settingsComponents";
import {resetSwarmProgress} from "../../progress/progressLoading";
import {forgetSettings} from "./savedSettings";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/config";
import {SWARM_CONFIG_FILE} from "../../session";
import {settingOf} from "./settingRows";
import {SwarmControlsMenu} from "./controls/controlsComponents";
import {openControlsMenu} from "./controls/controlsOpening";
import {activatedByRepeat, enabledMenuActionOf, padConfirms} from "../menuButtons";
import {moveMenuFocus, NEXT_BUTTON, PREVIOUS_BUTTON} from "../pause/pauseMenuButtons";
import {SettingValues} from "./settingValues";
import {changeFocusedValue, choiceListOpen, followChoiceList, isSettingButton, isSettingsEntry, isSettingValue} from "./settingsPad";
import {ScoreboardMirrorSystem} from "../../flow/scoreboardMirrorSystem";
import {SwarmArenaSystem} from "../../arena/arena";
import {playUiConfirmSound, playUiNavigateSound} from "../../audio/cueSounds";

const SETTINGS_PREFAB_FIELD = "SwarmConfig.menu.settingsPrefab";
const RESET_CONFIRM_PREFAB_FIELD = "SwarmConfig.menu.resetConfirmPrefab";
const NO_CLICKS: readonly UiClickEvent[] = [];
const NO_CHILDREN: readonly Entity[] = [];
const NO_EVENTS = 0;

const SwarmReset = {
    Config: "config",
    Progress: "progress",
} as const;

type SwarmReset = typeof SwarmReset[keyof typeof SwarmReset];

export class SwarmSettingsMenuSystem extends System {
    private _menus = this.createEntityQuery([SwarmSettingsMenu]);
    private _pauseMenus = this.createEntityQuery([SwarmPauseMenu]);
    private _coopMenus = this.createEntityQuery([SwarmCoopMenu]);
    private _controlsMenus = this.createEntityQuery([SwarmControlsMenu]);
    private readonly _entryOrder: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _values!: SettingValues;
    private _focusPending = false;
    private _resetConfirm: Entity = NULL_ENTITY;
    private _pendingReset: SwarmReset = SwarmReset.Config;
    private _focusSeen: Entity = NULL_ENTITY;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmArenaSystem, ScoreboardMirrorSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
        this._values = new SettingValues(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        if (!this._menus.hasEntity()) {
            if (this.opensMenu(input)) this.openMenu();
            return;
        }
        if (this._controlsMenus.hasEntity()) return;
        const listOpen = choiceListOpen(this.world);
        if (listOpen) followChoiceList(this.world, input, this._actions);
        else changeFocusedValue(this.world, input, this._actions);
        this._values.applySubmits();
        this._values.applyChanges();
        if (this.resetConfirmOpen() && input.actionPressed(this._actions.closeSettings)) closeUiModal(this.world, this._resetConfirm, EMITS_CANCEL);
        else if (this.applyClicks(input) || (!listOpen && (this.closesMenu(input) || this.applyPad(input)))) {
            this.closeMenu();
            return;
        }
        if (this._focusPending) this.focusFirstRowControl();
        else this.cueMenuInput();
        this.showResetQuestion();
        this._values.refresh();
    }

    private opensMenu(input: Input): boolean {
        if (this._coopMenus.hasEntity()) return false;
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Title && !this._pauseMenus.hasEntity()) return false;
        return input.actionPressed(this._actions.openSettings);
    }

    private closesMenu(input: Input): boolean {
        return input.actionPressed(this._actions.openSettings) || input.actionPressed(this._actions.closeSettings);
    }

    public openMenu(): void {
        if (this._menus.hasEntity() || this._focusPending) return;
        const prefab = requirePrefab(this.world.resources.get(SwarmConfig).menu.settingsPrefab, SETTINGS_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(SwarmSettingsMenu) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${SETTINGS_PREFAB_FIELD}) needs a SwarmSettingsMenu on its root entity`);
        }
        spawner.spawn(commandBufferOf(this.world), prefab);
        this._focusPending = true;
        playUiConfirmSound(this.world);
    }

    private cueMenuInput(): void {
        const focused = this.world.resources.tryGet(UiFocus)?.focused ?? NULL_ENTITY;
        const changed = (this.world.resources.tryGet(UiEvents)?.of("change").length ?? NO_EVENTS) > NO_EVENTS;
        if (changed || focused !== this._focusSeen) playUiNavigateSound(this.world);
        this._focusSeen = focused;
    }

    private focusFirstRowControl(): void {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        const menuNode = tree?.indexOf(this.menuEntity()) ?? NOT_IN_TREE;
        if (tree === undefined || menuNode === NOT_IN_TREE) return;
        for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
            if (!this.isRowControl(tree.entities[node])) continue;
            this.world.resources.getOrCreate(UiFocus).focus(tree.entities[node]);
            this._focusPending = false;
            this._focusSeen = tree.entities[node];
            return;
        }
    }

    private menuEntity(): Entity {
        let menu: Entity = NULL_ENTITY;
        this._menus.stream({read: {menu: SwarmSettingsMenu}}, {includeEntity: true}).consume(({entity}) => {
            if (menu === NULL_ENTITY) menu = entity;
        });
        return menu;
    }

    private isRowControl(entity: Entity): boolean {
        const entityManager = this.world.entityManager;
        return entityManager.hasComponent(entity, UiFocusable) && settingOf(entityManager, entity) !== undefined;
    }

    private closeMenu(): void {
        if (this.resetConfirmOpen()) closeUiModal(this.world, this._resetConfirm, WITHOUT_CANCEL);
        this._resetConfirm = NULL_ENTITY;
        const buffer = commandBufferOf(this.world);
        this._menus.stream({read: {menu: SwarmSettingsMenu}}, {includeEntity: true}).consume(({entity}) => this.destroyHierarchy(buffer, entity));
        this._values.forget();
        this._focusPending = false;
        playUiConfirmSound(this.world);
    }

    private destroyHierarchy(buffer: EntityCommandBuffer, entity: Entity): void {
        const children = this.world.entityManager.getComponent<Children>(entity, Children)?.children ?? NO_CHILDREN;
        for (const child of children) this.destroyHierarchy(buffer, child);
        buffer.destroyEntity(entity);
    }

    private applyClicks(input: Input): boolean {
        const clicks = this.clicks();
        for (let i = 0; i < clicks.length; i++) if (this.applyButton(clicks[i].target, this.buttonActionOf(clicks[i]), input)) return true;
        return false;
    }

    private applyPad(input: Input): boolean {
        const actions = this._actions, focused = this.world.resources.getOrCreate(UiFocus).focused;
        if (padConfirms(input, actions)) return this.applyButton(focused, enabledMenuActionOf(this.world, focused, SwarmSettingButton), input);
        const root = this.resetConfirmOpen() ? this._resetConfirm : this.menuEntity();
        if (actionStepWithoutKeyDown(this.world, actions.navigateDown)) moveMenuFocus(this.world, root, NEXT_BUTTON, this._entryOrder, isSettingsEntry);
        else if (actionStepWithoutKeyDown(this.world, actions.navigateUp)) moveMenuFocus(this.world, root, PREVIOUS_BUTTON, this._entryOrder, isSettingsEntry);
        else if (isSettingValue(this.world, focused)) return false;
        else if (actionStepWithoutKeyDown(this.world, actions.navigateRight)) moveMenuFocus(this.world, root, NEXT_BUTTON, this._entryOrder, isSettingButton);
        else if (actionStepWithoutKeyDown(this.world, actions.navigateLeft)) moveMenuFocus(this.world, root, PREVIOUS_BUTTON, this._entryOrder, isSettingButton);
        return false;
    }

    private applyButton(button: Entity, action: SwarmSettingAction | undefined, input: Input): boolean {
        if (action === SwarmSettingAction.Close) return true;
        if (action === undefined || (action === SwarmSettingAction.Controls && activatedByRepeat(input))) return false;
        playUiConfirmSound(this.world);
        if (action === SwarmSettingAction.Controls) openControlsMenu(this.world);
        else if (action === SwarmSettingAction.Reset) this.openResetConfirm(SwarmReset.Config);
        else if (action === SwarmSettingAction.ResetProgress) this.openResetConfirm(SwarmReset.Progress);
        else if (action === SwarmSettingAction.ConfirmReset) this.confirmReset(button);
        else if (action === SwarmSettingAction.CancelReset) closeUiModal(this.world, modalContaining(this.world, button), EMITS_CANCEL);
        return false;
    }

    private resetConfirmOpen(): boolean {
        const entityManager = this.world.entityManager;
        return entityManager.exists(this._resetConfirm) && entityManager.hasComponent(this._resetConfirm, UiModal);
    }

    private openResetConfirm(reset: SwarmReset): void {
        if (this.resetConfirmOpen()) return;
        const prefab = requirePrefab(this.world.resources.get(SwarmConfig).menu.resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(UiModal) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${RESET_CONFIRM_PREFAB_FIELD}) needs a UiModal on its root entity`);
        }
        this._pendingReset = reset;
        this._resetConfirm = spawner.spawn(commandBufferOf(this.world), prefab).root;
    }

    private showResetQuestion(): void {
        if (!this.resetConfirmOpen()) return;
        const entityManager = this.world.entityManager, menu = this.world.resources.get(SwarmConfig).menu;
        const confirm = entityManager.getComponent<SwarmResetConfirm>(this._resetConfirm, SwarmResetConfirm);
        if (confirm === undefined) throw new Error(`The ${RESET_CONFIRM_PREFAB_FIELD} prefab needs a SwarmResetConfirm on its root entity, naming its question text`);
        const text = entityManager.getComponent<UiText>(confirm.question, UiText);
        const wanted = this._pendingReset === SwarmReset.Progress ? menu.resetProgressQuestion : menu.resetConfigQuestion;
        if (text !== undefined && text.text !== wanted) text.text = wanted;
    }

    private confirmReset(button: Entity): void {
        if (this._pendingReset === SwarmReset.Progress) resetSwarmProgress(this.world);
        else this.resetConfig();
        closeUiModal(this.world, modalContaining(this.world, button), WITHOUT_CANCEL);
    }

    private clicks(): readonly UiClickEvent[] {
        return this.world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    }

    private buttonActionOf(click: UiClickEvent): SwarmSettingAction | undefined {
        if (click.button !== PointerButton.Left) return undefined;
        return this.world.entityManager.getComponent<SwarmSettingButton>(click.target, SwarmSettingButton)?.action;
    }

    private resetConfig(): void {
        const path = dataAssetPathOf(this.world.resources.get(SwarmConfig));
        if (path === undefined || this.world.resources.get(DataAssets).reload(path) === undefined) {
            throw new Error(`SwarmConfig has no asset values to reset to: load it from ${SWARM_CONFIG_FILE} through "resources" in jsengine.project.json`);
        }
        forgetSettings(this.world);
    }
}
