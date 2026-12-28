import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input, Key} from "@jsengine/engine/input";
import {NameMenuPhase, NameMenuWatch} from "@jsengine/engine/leaderboards/menu";
import {GameMenu, MenuAxis} from "@jsengine/engine/ui/gameMenu";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/config";
import {leaveRunForTitle, SwarmRunRequests} from "../../flow/runTransitions";
import {restartSharesPlayKey} from "../../input/controls/boundActions";
import {swarmControlsOf} from "../../input/controls/swarmControls";
import {sentRunResultOf} from "../../progress/onlineScores";
import {ShipCommandSystem} from "../../player/shipCommandSystem";
import {openSwarmNameMenu} from "../highScores/highScoresState";
import {SwarmHud} from "../hud/hudComponents";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {SwarmGameOverAction, SwarmGameOverButton} from "./gameOverComponents";

const NO_DELAY_MS = 0;
const BUTTONS_DISABLED = true;
const BUTTONS_ENABLED = false;
const ACTIONS: readonly SwarmGameOverAction[] = Object.values(SwarmGameOverAction);

export class SwarmGameOverMenuSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private readonly _menu = new GameMenu(this, SwarmGameOverButton, MenuAxis.Both);
    private readonly _nameMenu = new NameMenuWatch();
    private _actions!: ProjectInputActions;
    private _runOver = false;
    private _accepting = false;
    private _delayRemainingMs = NO_DELAY_MS;
    private _lastFocused: SwarmGameOverAction = SwarmGameOverAction.Retry;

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
        const runOver = this.world.resources.get(SwarmState).phase === SwarmPhase.GameOver;
        this._menu.adopt(this._huds.tryGetSingleton({hud: SwarmHud})?.hud.gameOver ?? NULL_ENTITY);
        if (runOver !== this._runOver) this.beginOrEnd(runOver);
        const nameMenu = this._nameMenu.phaseIn(this.world);
        if (!runOver) return;
        if (!this._accepting) this.waitForFreshPress(this.world.resources.get(Input));
        else if (!this._settingsMenus.hasEntity()) this.runBelowNameMenu(nameMenu);
    }

    private beginOrEnd(runOver: boolean): void {
        this._runOver = runOver;
        this._accepting = false;
        this._lastFocused = SwarmGameOverAction.Retry;
        this._delayRemainingMs = this.world.resources.get(SwarmConfig).hud.gameOver.confirmDelayMs;
        this.disableButtons(BUTTONS_DISABLED);
        this.world.resources.getOrCreate(SwarmRunRequests).restartKeyAccepted = !runOver || !restartSharesPlayKey(swarmControlsOf(this.world));
    }

    private waitForFreshPress(input: Input): void {
        this._delayRemainingMs -= this.world.time.deltaTimeMs;
        if (this._delayRemainingMs > NO_DELAY_MS || this.confirmHeld(input)) return;
        this._accepting = true;
        this.world.resources.getOrCreate(SwarmRunRequests).restartKeyAccepted = true;
        this.disableButtons(BUTTONS_ENABLED);
    }

    private confirmHeld(input: Input): boolean {
        const actions = this._actions;
        return input.actionHeld(actions.bomb) || input.actionHeld(actions.start) || input.actionHeld(actions.menuConfirm) || input.keyHeld(Key.Space);
    }

    private runBelowNameMenu(nameMenu: NameMenuPhase): void {
        const closed = nameMenu === NameMenuPhase.Closed;
        this.world.resources.getOrCreate(SwarmRunRequests).restartKeyAccepted = closed;
        if (closed) this.runMenu();
        else if (nameMenu === NameMenuPhase.JustClosed && !sentRunResultOf(this.world).needsName) this._menu.focus(SwarmGameOverAction.Retry);
    }

    private runMenu(): void {
        this.keepFocus();
        switch (this._menu.run()) {
            case SwarmGameOverAction.Retry:
                this.world.resources.getOrCreate(SwarmRunRequests).restart = true;
                return;
            case SwarmGameOverAction.Title:
                leaveRunForTitle(this.world);
                return;
            case SwarmGameOverAction.EnterName:
                openSwarmNameMenu(this.world);
                return;
        }
    }

    private keepFocus(): void {
        const focused = this._menu.focusedAction();
        if (focused !== undefined) this._lastFocused = focused;
        else {
            if (this._lastFocused === SwarmGameOverAction.EnterName) this._lastFocused = SwarmGameOverAction.Retry;
            this._menu.focus(this._lastFocused);
        }
    }

    private disableButtons(disabled: boolean): void {
        for (const action of ACTIONS) this._menu.disable(action, disabled);
    }
}
