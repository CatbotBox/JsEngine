import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {Input, Key} from "@jsengine/engine/input";
import {NOT_IN_TREE, UiFocus, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/config";
import {SwarmRunRequests} from "../../flow/runTransitions";
import {restartSharesPlayKey} from "../../input/controls/boundActions";
import {swarmControlsOf} from "../../input/controls/swarmControls";
import {ShipCommandSystem} from "../../player/shipCommandSystem";
import {playUiConfirmSound} from "../../audio/cueSounds";
import {leaveRunForTitle} from "../coop/leaveRun";
import {SwarmHud} from "../hud/hudComponents";
import {clickedMenuAction, enabledMenuActionOf} from "../menuButtons";
import {moveMenuFocus, NEXT_BUTTON, PREVIOUS_BUTTON} from "../pause/pauseMenuButtons";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {SwarmGameOverAction, SwarmGameOverButton} from "./gameOverComponents";

const NO_DELAY_MS = 0;
const BUTTONS_ENABLED = true;
const BUTTONS_DISABLED = false;
const FOCUS_ROWS = {read: {button: SwarmGameOverButton}};
const ENABLE_ROWS = {write: {interactable: UiInteractable}};
const WITH_ENTITIES = {includeEntity: true} as const;
const EVERY_BUTTON = {includeDisabled: true} as const;

function isGameOverEntry(world: World, entity: Entity): boolean {
    return enabledMenuActionOf(world, entity, SwarmGameOverButton) !== undefined;
}

export class SwarmGameOverMenuSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private _buttons = this.createEntityQuery([SwarmGameOverButton, UiInteractable]);
    private _actions!: ProjectInputActions;
    private readonly _entryOrder: Entity[] = [];
    private _runOver = false;
    private _accepting = false;
    private _delayRemainingMs = NO_DELAY_MS;
    private _lastFocused: Entity = NULL_ENTITY;
    private _retryButton: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [ShipCommandSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState), input = this.world.resources.get(Input);
        const runOver = state.phase === SwarmPhase.GameOver;
        if (runOver !== this._runOver) this.beginOrEnd(runOver);
        if (!runOver) return;
        if (!this._accepting) {
            this.waitForFreshPress(input);
            return;
        }
        if (this._settingsMenus.hasEntity()) return;
        const focused = this.followFocus();
        const confirmed = input.actionPressed(this._actions.menuConfirm) && !input.tapped ? focused : undefined;
        const chosen = clickedMenuAction(this.world, SwarmGameOverButton) ?? confirmed;
        if (chosen !== undefined) this.choose(chosen, state);
        else if (this.pressedNext(input)) this.moveFocus(NEXT_BUTTON);
        else if (this.pressedPrevious(input)) this.moveFocus(PREVIOUS_BUTTON);
    }

    private beginOrEnd(runOver: boolean): void {
        this._runOver = runOver;
        this._accepting = false;
        this._lastFocused = NULL_ENTITY;
        this._delayRemainingMs = this.world.resources.get(SwarmConfig).hud.gameOver.confirmDelayMs;
        this.setButtonsEnabled(BUTTONS_DISABLED);
        this.world.resources.getOrCreate(SwarmRunRequests).restartKeyAccepted = !runOver || !restartSharesPlayKey(swarmControlsOf(this.world));
    }

    private waitForFreshPress(input: Input): void {
        input.claimTap();
        this._delayRemainingMs -= this.world.time.deltaTimeMs;
        if (this._delayRemainingMs > NO_DELAY_MS || this.confirmHeld(input)) return;
        this._accepting = true;
        this.world.resources.getOrCreate(SwarmRunRequests).restartKeyAccepted = true;
        this.setButtonsEnabled(BUTTONS_ENABLED);
    }

    private confirmHeld(input: Input): boolean {
        const actions = this._actions;
        return input.actionHeld(actions.bomb) || input.actionHeld(actions.start) || input.actionHeld(actions.menuConfirm) || input.keyHeld(Key.Space);
    }

    private pressedNext(input: Input): boolean {
        return input.actionPressed(this._actions.navigateDown) || input.actionPressed(this._actions.navigateRight);
    }

    private pressedPrevious(input: Input): boolean {
        return input.actionPressed(this._actions.navigateUp) || input.actionPressed(this._actions.navigateLeft);
    }

    private choose(action: SwarmGameOverAction, state: SwarmState): void {
        playUiConfirmSound(this.world);
        switch (action) {
            case SwarmGameOverAction.Retry:
                this.world.resources.getOrCreate(SwarmRunRequests).restart = true;
                return;
            case SwarmGameOverAction.Title:
                leaveRunForTitle(this.world, state);
                return;
        }
    }

    private followFocus(): SwarmGameOverAction | undefined {
        const focus = this.world.resources.getOrCreate(UiFocus);
        if (!this.canHoldFocus(focus.focused)) {
            const restored = this.canHoldFocus(this._lastFocused) ? this._lastFocused : this.retryButton();
            if (!this.canHoldFocus(restored)) return undefined;
            focus.focus(restored);
        }
        this._lastFocused = focus.focused;
        return enabledMenuActionOf(this.world, focus.focused, SwarmGameOverButton);
    }

    private moveFocus(direction: number): void {
        const menu = this._huds.tryGetSingleton({hud: SwarmHud})?.hud.gameOverMenu ?? NULL_ENTITY;
        moveMenuFocus(this.world, menu, direction, this._entryOrder, isGameOverEntry);
        this._lastFocused = this.world.resources.getOrCreate(UiFocus).focused;
    }

    private canHoldFocus(entity: Entity): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        return entity !== NULL_ENTITY && tree !== undefined && tree.indexOf(entity) !== NOT_IN_TREE && isGameOverEntry(this.world, entity);
    }

    private retryButton(): Entity {
        this._retryButton = NULL_ENTITY;
        this._buttons.stream(FOCUS_ROWS, WITH_ENTITIES).consume(({entity, button}) => {
            if (button.action === SwarmGameOverAction.Retry) this._retryButton = entity;
        });
        return this._retryButton;
    }

    private setButtonsEnabled(enabled: boolean): void {
        this._buttons.stream(ENABLE_ROWS, EVERY_BUTTON).consume(({interactable}) => {
            if (interactable.disabled === !enabled) return Unchanged;
            interactable.disabled = !enabled;
            return undefined;
        });
    }
}
