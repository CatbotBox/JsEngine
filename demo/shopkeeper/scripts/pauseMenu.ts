import {SpriteAnimationSystem, TweenPositionSystem, TweenUiOffsetSystem} from "@jsengine/engine/animation";
import {commandBufferOf, HeldSystems, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {ShopDaySummary, ShopMenuAction, ShopPauseMenu, ShopUi} from "./components";
import {CONFIG_FILE} from "./configFile";
import {ShopCustomerSystem} from "./customerSystem";
import {ShopEmoteSystem} from "./emoteSystem";
import {clickedMenuAction, focusedMenuAction, focusFirstMenuButton, moveMenuFocus} from "./menuButtons";
import {menuStepOf, NO_MENU_STEP} from "./menuInput";
import {ShopPage, shopRunRequestsOf} from "./runRequests";
import {ShopActionSystem} from "./shopActionSystem";
import {playShopSound} from "./shopSounds";
import {ShopSystem} from "./shopSystem";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const PAUSE_PREFAB_FIELD = "ShopConfig.pauseMenuPrefab";
const PAUSABLE_PHASES: readonly ShopPhase[] = [ShopPhase.Waiting, ShopPhase.Arriving, ShopPhase.Haggling, ShopPhase.Leaving];
const NO_SYSTEMS: readonly SystemCtor<System>[] = [];
const NO_MENU_ENTITIES: readonly Entity[] = [];

function shopSystems(): readonly SystemCtor<System>[] {
    return [ShopCustomerSystem, ShopEmoteSystem, SpriteAnimationSystem, TweenPositionSystem, TweenUiOffsetSystem];
}

export class ShopPauseSystem extends ShopSystem {
    private readonly _shopUis = this.createEntityQuery([ShopUi]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _held = new HeldSystems();
    private readonly _heldWhilePaused = shopSystems();
    private readonly _buttonOrder: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _menuRoot: Entity = NULL_ENTITY;
    private _menuEntities: readonly Entity[] = NO_MENU_ENTITIES;
    private _focusPending = false;
    private _resumePending = false;

    override updateBefore(): readonly SystemCtor<System>[] {
        return [...super.updateBefore(), ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(ShopState), input = this.world.resources.get(Input);
        if (this._resumePending) {
            this._resumePending = false;
            state.paused = false;
        }
        if (this._menuRoot !== NULL_ENTITY) this.runMenu(state, input);
        else if (this.pausable(state) && (input.actionPressed(this._actions.pause) || clickedMenuAction(this.world) === ShopMenuAction.Pause)) this.open(state);
        this._held.holdOnly(this.world, state.paused ? this._heldWhilePaused : NO_SYSTEMS);
    }

    private pausable(state: ShopState): boolean {
        return this._shopUis.hasEntity() && !this._summaries.hasEntity() && PAUSABLE_PHASES.includes(state.phase);
    }

    private open(state: ShopState): void {
        const prefab = requirePrefab(this.world.resources.get(ShopConfig).pauseMenuPrefab, PAUSE_PREFAB_FIELD, CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(ShopPauseMenu) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${PAUSE_PREFAB_FIELD}) needs a ShopPauseMenu on its root entity`);
        }
        const spawned = spawner.spawn(commandBufferOf(this.world), prefab);
        this._menuRoot = spawned.root;
        this._menuEntities = spawned.entities;
        this._focusPending = true;
        state.paused = true;
    }

    private close(): void {
        const buffer = commandBufferOf(this.world), entityManager = this.entityManager;
        for (const entity of this._menuEntities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._menuEntities = NO_MENU_ENTITIES;
        this._menuRoot = NULL_ENTITY;
        this._focusPending = false;
        this._resumePending = true;
    }

    private runMenu(state: ShopState, input: Input): void {
        const requests = shopRunRequestsOf(this.world);
        if (requests.page !== ShopPage.None) return;
        const actions = this._actions;
        if (!this.pausable(state) || input.actionPressed(actions.pause) || input.actionPressed(actions.menuBack)) {
            this.close();
            return;
        }
        if (this._focusPending && focusFirstMenuButton(this.world, this._menuRoot, this._buttonOrder)) this._focusPending = false;
        const action = clickedMenuAction(this.world) ?? (input.actionPressed(actions.menuConfirm) ? focusedMenuAction(this.world) : undefined);
        if (action !== undefined) playShopSound(this.world, this.world.resources.get(ShopConfig).sounds.menuConfirm);
        if (action === ShopMenuAction.Resume) {
            this.close();
            return;
        }
        if (action === ShopMenuAction.BackToTitle) {
            this.close();
            requests.returnToTitle = true;
            return;
        }
        if (action === ShopMenuAction.HowToPlay) {
            requests.page = ShopPage.HowToPlay;
            return;
        }
        if (action === ShopMenuAction.Settings) {
            requests.page = ShopPage.Settings;
            return;
        }
        const steps = menuStepOf(this.world, actions.navigateUp, actions.navigateDown);
        if (steps !== NO_MENU_STEP) moveMenuFocus(this.world, this._menuRoot, steps, this._buttonOrder);
    }
}
