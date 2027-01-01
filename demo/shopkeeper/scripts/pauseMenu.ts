import {SpriteAnimationSystem, TweenPositionSystem, TweenUiOffsetSystem} from "@jsengine/engine/animation";
import {HeldSystems} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {ShopDaySummary, ShopMenuAction, ShopMenuButton, ShopUi} from "./components";
import {CONFIG_FILE} from "./configFile";
import {ShopCustomerSystem} from "./customerSystem";
import {ShopEmoteSystem} from "./emoteSystem";
import {ShopPage, shopRunRequestsOf} from "./runRequests";
import {ShopActionSystem} from "./shopActionSystem";
import {ShopSystem} from "./shopSystem";
import {clickedComponent} from "./stepArrows";
import {ShopConfig, ShopPhase, ShopState} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const PAUSE_PREFAB_FIELD = "ShopConfig.pauseMenuPrefab";
const PAUSABLE_PHASES: readonly ShopPhase[] = [ShopPhase.Waiting, ShopPhase.Arriving, ShopPhase.Haggling, ShopPhase.Leaving];
const NO_SYSTEMS: readonly SystemCtor<System>[] = [];

function shopSystems(): readonly SystemCtor<System>[] {
    return [ShopCustomerSystem, ShopEmoteSystem, SpriteAnimationSystem, TweenPositionSystem, TweenUiOffsetSystem];
}

export class ShopPauseSystem extends ShopSystem {
    private readonly _shopUis = this.createEntityQuery([ShopUi]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _menu = new GameMenu(this, ShopMenuButton);
    private readonly _held = new HeldSystems();
    private readonly _heldWhilePaused = shopSystems();
    private _actions!: ProjectInputActions;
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
        const state = this.world.resources.get(ShopState);
        if (this._resumePending) {
            this._resumePending = false;
            state.paused = false;
        }
        if (this._menu.isOpen) this.runMenu(state);
        else if (this.pausable(state) && this.pausePressed()) this.open(state);
        this._held.holdOnly(this.world, state.paused ? this._heldWhilePaused : NO_SYSTEMS);
    }

    private pausable(state: ShopState): boolean {
        return this._shopUis.hasEntity() && !this._summaries.hasEntity() && PAUSABLE_PHASES.includes(state.phase);
    }

    private pausePressed(): boolean {
        return this.world.resources.get(Input).actionPressed(this._actions.pause) || clickedComponent(this.world, ShopMenuButton)?.action === ShopMenuAction.Pause;
    }

    private open(state: ShopState): void {
        this._menu.open(requirePrefab(this.world.resources.get(ShopConfig).pauseMenuPrefab, PAUSE_PREFAB_FIELD, CONFIG_FILE));
        state.paused = true;
    }

    private close(): void {
        this._menu.leave();
        this._resumePending = true;
    }

    private runMenu(state: ShopState): void {
        const requests = shopRunRequestsOf(this.world);
        if (requests.page !== ShopPage.None) return;
        switch (this.pausable(state) ? this._menu.run(ShopMenuAction.Resume) : ShopMenuAction.Resume) {
            case ShopMenuAction.Resume:
                this.close();
                return;
            case ShopMenuAction.BackToTitle:
                this.close();
                requests.returnToTitle = true;
                return;
            case ShopMenuAction.HowToPlay:
                requests.page = ShopPage.HowToPlay;
                return;
            case ShopMenuAction.Settings:
                requests.page = ShopPage.Settings;
                return;
        }
    }
}
