import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {DataAssets, dataAssetPathOf, PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Children} from "@jsengine/engine/translation";
import {closeUiModal, EMITS_CANCEL, modalContaining, NOT_IN_TREE, UiEvents, UiFocus, UiFocusable, UiModal, UiTreeIndex, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {SwarmPauseMenu, SwarmSettingAction, SwarmSettingButton, SwarmSettingsMenu} from "./components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/config";
import {SWARM_CONFIG_FILE} from "./session";
import {settingOf} from "./settingRows";
import {SettingValues} from "./settingValues";
import {ScoreboardMirrorSystem} from "./scoreboard";
import {SwarmArenaSystem} from "./arena";

const SETTINGS_PREFAB_FIELD = "SwarmConfig.menu.settingsPrefab";
const RESET_CONFIRM_PREFAB_FIELD = "SwarmConfig.menu.resetConfirmPrefab";
const NO_CLICKS: readonly UiClickEvent[] = [];
const NO_CHILDREN: readonly Entity[] = [];

export class SwarmSettingsMenuSystem extends System {
    private _menus = this.createEntityQuery([SwarmSettingsMenu]);
    private _pauseMenus = this.createEntityQuery([SwarmPauseMenu]);
    private _actions!: ProjectInputActions;
    private _values!: SettingValues;
    private _focusPending = false;
    private _resetConfirm: Entity = NULL_ENTITY;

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
        this._values.applySubmits();
        this._values.applyChanges();
        if (input.actionPressed(this._actions.openSettings) || input.actionPressed(this._actions.closeSettings) || this.applyClicks()) {
            this.closeMenu();
            return;
        }
        if (this._focusPending) this.focusFirstRowControl();
        this._values.refresh();
    }

    private opensMenu(input: Input): boolean {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Title && !this._pauseMenus.hasEntity()) return false;
        return input.actionPressed(this._actions.openSettings) || this.clicked(SwarmSettingAction.Open);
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
    }

    private focusFirstRowControl(): void {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        const menuNode = tree?.indexOf(this.menuEntity()) ?? NOT_IN_TREE;
        if (tree === undefined || menuNode === NOT_IN_TREE) return;
        for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
            if (!this.isRowControl(tree.entities[node])) continue;
            this.world.resources.getOrCreate(UiFocus).focus(tree.entities[node]);
            this._focusPending = false;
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
    }

    private destroyHierarchy(buffer: EntityCommandBuffer, entity: Entity): void {
        const children = this.world.entityManager.getComponent<Children>(entity, Children)?.children ?? NO_CHILDREN;
        for (const child of children) this.destroyHierarchy(buffer, child);
        buffer.destroyEntity(entity);
    }

    private clicked(action: SwarmSettingAction): boolean {
        const clicks = this.clicks();
        for (let i = 0; i < clicks.length; i++) {
            if (this.buttonActionOf(clicks[i]) === action) return true;
        }
        return false;
    }

    private applyClicks(): boolean {
        const clicks = this.clicks();
        for (let i = 0; i < clicks.length; i++) {
            const action = this.buttonActionOf(clicks[i]);
            if (action === SwarmSettingAction.Close) return true;
            if (action === SwarmSettingAction.Reset) this.openResetConfirm();
            else if (action === SwarmSettingAction.ConfirmReset) this.confirmReset(clicks[i].target);
            else if (action === SwarmSettingAction.CancelReset) closeUiModal(this.world, modalContaining(this.world, clicks[i].target), EMITS_CANCEL);
        }
        return false;
    }

    private resetConfirmOpen(): boolean {
        const entityManager = this.world.entityManager;
        return entityManager.exists(this._resetConfirm) && entityManager.hasComponent(this._resetConfirm, UiModal);
    }

    private openResetConfirm(): void {
        if (this.resetConfirmOpen()) return;
        const prefab = requirePrefab(this.world.resources.get(SwarmConfig).menu.resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(UiModal) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${RESET_CONFIRM_PREFAB_FIELD}) needs a UiModal on its root entity`);
        }
        this._resetConfirm = spawner.spawn(commandBufferOf(this.world), prefab).root;
    }

    private confirmReset(button: Entity): void {
        this.resetConfig();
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
    }
}
