import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmCoopMenu} from "../coop/coopComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../generated/config";
import {isConnectedClient} from "../../session";
import {cycledOption} from "../../flow/runOptions";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {saveRunOptions, swarmProgressOf} from "../../progress/progress";
import {nextTitleScores, titleMenuOf} from "./titleMenu";
import {isDifficultyUnlocked, isShipUnlocked} from "../../progress/unlocks";
import {playUiNavigateSound} from "../../audio/cueSounds";
import {ShipCommandSystem} from "../../player/shipCommandSystem";

const NEXT_OPTION = 1;
const PREVIOUS_OPTION = -1;
const SAME_OPTION = 0;
const SHIP_MODELS_LIST = "shipModels";
const DIFFICULTIES_LIST = "difficulties";

export class TitleSelectSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _coopMenus = this.createEntityQuery([SwarmCoopMenu]);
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
        return [ShipCommandSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmRunOptions);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Title || this._settingsMenus.hasEntity() || this._coopMenus.hasEntity() || isConnectedClient(this.world)) return;
        const input = this.world.resources.get(Input), options = this.world.resources.get(SwarmRunOptions), config = this.world.resources.get(SwarmConfig);
        const actions = this._actions, menu = titleMenuOf(this.world), unlocks = swarmProgressOf(this.world).unlocks;
        const shipStep = this.stepOf(input, actions.navigateLeft, actions.navigateRight);
        const difficultyStep = this.stepOf(input, actions.navigateUp, actions.navigateDown);
        if (shipStep !== SAME_OPTION) menu.ship = cycledOption(menu.ship, shipStep, config.shipModels.length, SHIP_MODELS_LIST);
        if (difficultyStep !== SAME_OPTION) menu.difficulty = cycledOption(menu.difficulty, difficultyStep, config.difficulties.length, DIFFICULTIES_LIST);
        const cyclesScores = input.actionPressed(actions.cycleHighScores);
        if (cyclesScores) menu.scores = nextTitleScores(menu.scores);
        if (shipStep !== SAME_OPTION || difficultyStep !== SAME_OPTION || cyclesScores) playUiNavigateSound(this.world);
        const chosenShip = isShipUnlocked(config, unlocks, menu.ship) && options.ship !== menu.ship;
        const chosenDifficulty = isDifficultyUnlocked(config, unlocks, menu.difficulty) && options.difficulty !== menu.difficulty;
        if (chosenShip) options.ship = menu.ship;
        if (chosenDifficulty) options.difficulty = menu.difficulty;
        if (chosenShip || chosenDifficulty) saveRunOptions(this.world);
    }

    private stepOf(input: Input, previous: InputAction, next: InputAction): number {
        if (input.actionPressed(previous)) return PREVIOUS_OPTION;
        if (input.actionPressed(next)) return NEXT_OPTION;
        return SAME_OPTION;
    }
}
