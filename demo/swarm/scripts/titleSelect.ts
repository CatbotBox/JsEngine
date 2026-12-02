import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {SwarmSettingsMenu} from "./components";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../generated/config";
import {isConnectedClient} from "./session";
import {cycledOption} from "./runOptions";
import {SwarmSettingsMenuSystem} from "./settingsMenu";

const NEXT_OPTION = 1;
const PREVIOUS_OPTION = -1;
const SAME_OPTION = 0;
const SHIP_MODELS_LIST = "shipModels";
const DIFFICULTIES_LIST = "difficulties";

export class TitleSelectSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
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

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmRunOptions);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Title || this._settingsMenus.hasEntity() || isConnectedClient(this.world)) return;
        const input = this.world.resources.get(Input), options = this.world.resources.get(SwarmRunOptions), config = this.world.resources.get(SwarmConfig);
        const actions = this._actions;
        const shipStep = this.stepOf(input, actions.navigateLeft, actions.navigateRight);
        const difficultyStep = this.stepOf(input, actions.navigateUp, actions.navigateDown);
        if (shipStep !== SAME_OPTION) options.ship = cycledOption(options.ship, shipStep, config.shipModels.length, SHIP_MODELS_LIST);
        if (difficultyStep !== SAME_OPTION) options.difficulty = cycledOption(options.difficulty, difficultyStep, config.difficulties.length, DIFFICULTIES_LIST);
    }

    private stepOf(input: Input, previous: InputAction, next: InputAction): number {
        if (input.actionPressed(previous)) return PREVIOUS_OPTION;
        if (input.actionPressed(next)) return NEXT_OPTION;
        return SAME_OPTION;
    }
}
