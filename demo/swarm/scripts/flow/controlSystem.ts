import {CoopSessionSystem, takeCoopEnded} from "@jsengine/engine/coop";
import {isCoopMenuOpen} from "@jsengine/engine/coop/menu";
import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {quittingOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {isHighScoresOrNameOpen} from "../ui/highScores/highScoresState";
import {SwarmHud} from "../ui/hud/hudComponents";
import {SwarmPauseMenu} from "../ui/pause/pauseComponents";
import {SwarmSettingsMenu} from "../ui/settings/settingsComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {isPlayPhase} from "../session";
import {countDownQuitConfirm, disarmQuitConfirm, quitConfirmArmed, quitsWithConfirm, SwarmQuitConfirm} from "./quitConfirm";
import {showSwarmTitle} from "./runTransitions";
import {playUiNavigateSound} from "../audio/cueSounds";
import {PlayerShipSystem} from "../player/playerShipSystem";
import {ShipCommandSystem} from "../player/shipCommandSystem";
import {SwarmUiDisplaySystem} from "../ui/settings/uiDisplay";

export class SwarmControlSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _pauseMenus = this.createEntityQuery([SwarmPauseMenu]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmUiDisplaySystem, ShipCommandSystem, PlayerShipSystem, CoopSessionSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (takeCoopEnded(this.world)) showSwarmTitle(this.world);
        const input = this.world.resources.get(Input);
        if (this.quits(input)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(this._actions.toggleHud) && !this._settingsMenus.hasEntity() && !isHighScoresOrNameOpen(this.world) && !this.cyclesTitleScores(input)) this.toggleHud();
    }

    private quits(input: Input): boolean {
        const confirm = this.world.resources.getOrCreate(SwarmQuitConfirm);
        if (!quittingOffered(this.world)) {
            disarmQuitConfirm(confirm);
            return false;
        }
        return (input.actionPressed(this._actions.quit) && !this.escapeOwnedByMenus(input)) || this.confirmsQuit(input, confirm);
    }

    private confirmsQuit(input: Input, confirm: SwarmQuitConfirm): boolean {
        const state = this.world.resources.tryGet(SwarmState), config = this.world.resources.tryGet(SwarmConfig);
        if (state === undefined || config === undefined || !quitsWithConfirm(state.phase) || this.menuOpen()) {
            disarmQuitConfirm(confirm);
            return false;
        }
        countDownQuitConfirm(confirm, this.world.time.deltaTimeMs);
        if (!input.actionPressed(this._actions.back)) return false;
        if (quitConfirmArmed(this.world)) return true;
        confirm.remainingMs = config.hud.quitConfirm.windowMs;
        playUiNavigateSound(this.world);
        return false;
    }

    private cyclesTitleScores(input: Input): boolean {
        return this.world.resources.tryGet(SwarmState)?.phase === SwarmPhase.Title && input.actionPressed(this._actions.cycleHighScores);
    }

    private escapeOwnedByMenus(input: Input): boolean {
        if (this.menuOpen() && input.actionPressed(this._actions.menuBack)) return true;
        if (!input.actionPressed(this._actions.pause)) return false;
        const state = this.world.resources.tryGet(SwarmState);
        return this._pauseMenus.hasEntity() || (state !== undefined && isPlayPhase(state.phase));
    }

    private menuOpen(): boolean {
        return this._settingsMenus.hasEntity() || isCoopMenuOpen(this.world) || isHighScoresOrNameOpen(this.world);
    }

    private toggleHud(): void {
        const hud = this._huds.tryGetSingleton({hud: SwarmHud})?.hud.hud ?? NULL_ENTITY;
        if (hud !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(hud, !this.world.entityManager.isEnabled(hud));
    }
}
