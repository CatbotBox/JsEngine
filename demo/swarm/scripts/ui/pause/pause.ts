import {hostedJoinAddressesOf} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, HeldSystems, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import {formatHudText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmPauseAction, SwarmPauseButton, SwarmPauseNote} from "./pauseComponents";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmConfig, SwarmState} from "../../../generated/resources";
import {isNetworked, isPlayPhase, SWARM_CONFIG_FILE} from "../../session";
import {leaveRunForTitle, SwarmRunRequests} from "../../flow/runTransitions";
import {SwarmControlSystem} from "../../flow/controlSystem";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {PauseInvite} from "./pauseInvite";
import {simulationSystems} from "./simulationSystems";

const PAUSE_PREFAB_FIELD = "SwarmConfig.menu.pausePrefab";
const LINE_BREAK = "\n";
const NO_SYSTEMS: readonly SystemCtor<System>[] = [];

export class SwarmPauseMenuSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private readonly _menu = new GameMenu(this, SwarmPauseButton);
    private readonly _invite = new PauseInvite(this._menu);
    private readonly _held = new HeldSystems();
    private readonly _simulation = simulationSystems();
    private _actions!: ProjectInputActions;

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
        return [SwarmControlSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState), networked = isNetworked(this.world);
        if (this._menu.isOpen) this.runMenu(state, networked);
        else if (isPlayPhase(state.phase) && !this._settingsMenus.hasEntity() && this.world.resources.get(Input).actionPressed(this._actions.pause)) this.open(state, networked);
        this._held.holdOnly(this.world, state.paused && !networked ? this._simulation : NO_SYSTEMS);
    }

    private open(state: SwarmState, networked: boolean): void {
        this._menu.open(requirePrefab(this.world.resources.get(SwarmConfig).menu.pausePrefab, PAUSE_PREFAB_FIELD, SWARM_CONFIG_FILE));
        this._invite.begin();
        state.paused = !networked;
        cueMenu(this.world, MenuCue.Confirm);
    }

    private runMenu(state: SwarmState, networked: boolean): void {
        if (!isPlayPhase(state.phase)) {
            this.resume(state);
            return;
        }
        this._menu.write(SwarmPauseNote, networked ? this.networkedNote() : formatHudText(this.world.resources.get(SwarmConfig).menu.pausedNoteFormat, {wave: state.wave, score: state.score}));
        this._menu.disable(SwarmPauseAction.Restart, networked);
        this._invite.refresh(this.world);
        switch (this._menu.run(SwarmPauseAction.Resume)) {
            case SwarmPauseAction.Resume:
                this.resume(state);
                return;
            case SwarmPauseAction.Settings:
                this.world.tryGetSystem(SwarmSettingsMenuSystem)?.openMenu();
                return;
            case SwarmPauseAction.Restart:
                this.world.resources.getOrCreate(SwarmRunRequests).restart = true;
                this._menu.close();
                return;
            case SwarmPauseAction.CopyInvite:
                this._invite.copy(this.world);
                return;
            case SwarmPauseAction.QuitToTitle:
                this._menu.close();
                leaveRunForTitle(this.world);
                return;
            case SwarmPauseAction.QuitGame:
                quitWhereOffered(this.world);
                return;
        }
    }

    private resume(state: SwarmState): void {
        this._menu.close();
        state.paused = false;
    }

    private networkedNote(): string {
        const {coop, menu} = this.world.resources.get(SwarmConfig), addresses = hostedJoinAddressesOf(this.world).slice(0, coop.lanAddressesShown);
        return addresses.length === 0 ? menu.coopPauseNote : formatHudText(coop.hostPauseNoteFormat, {addresses: addresses.join(LINE_BREAK)});
    }
}
