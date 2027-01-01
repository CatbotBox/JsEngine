import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {GhostOwner, InterpolatedGhost, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {pointerWorldPositionInto} from "@jsengine/engine/rendering";
import type {WorldPosition} from "@jsengine/engine/rendering";
import type {Int} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {NO_AUGMENT_CHOICE, NO_RUN_OPTION_CHOICE, Ship, ShipCommand} from "./shipComponents";
import {AugmentCardPresses} from "../augments/augmentCardPresses";
import {augmentCardsIn, SwarmAugmentChoice} from "../ui/hud/hudPanelComponents";
import {SwarmPauseMenu} from "../ui/pause/pauseComponents";
import {SwarmSettingsMenu} from "../ui/settings/settingsComponents";
import {SwarmArena} from "../arena/arena";
import {SwarmPhase, SwarmRunOptions, SwarmState} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";
import {SwarmRunRequests, takeRestartRequest} from "../flow/runTransitions";
import {SwarmUiDisplaySystem} from "../ui/settings/uiDisplay";

const NEXT_PRESS = 1;
const NO_CARDS: readonly Entity[] = [];
const COMMAND_ROWS = {write: {command: ShipCommand}, optional: {owner: GhostOwner}};

export class ShipCommandSystem extends System {
    private _ships = this.createEntityQuery([Ship, ShipCommand], [InterpolatedGhost]);
    private _pauseMenus = this.createEntityQuery([SwarmPauseMenu]);
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _augmentPanels = this.createEntityQuery([SwarmAugmentChoice]);
    private readonly _cardPresses = new AugmentCardPresses();
    private _actions!: ProjectInputActions;
    private _pointer: WorldPosition = {x: 0, y: 0};
    private _localOwner = NO_GHOST_OWNER;
    private _aimsAtPointer = false;
    private _bombPressed = false;
    private _restartPressed = false;
    private _rerollPressed = false;
    private _skipPressed = false;
    private _augmentChoice = NO_AUGMENT_CHOICE;
    private _shipChoice = NO_RUN_OPTION_CHOICE;
    private _difficultyChoice = NO_RUN_OPTION_CHOICE;
    private _choiceActions!: readonly InputAction[];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmUiDisplaySystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._ships);
        this._actions = projectInputActionsOf(this.world);
        this._choiceActions = [this._actions.chooseFirstAugment, this._actions.chooseSecondAugment, this._actions.chooseThirdAugment];
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input), state = this.world.resources.get(SwarmState), phase = state.phase, actions = this._actions;
        const menuOpen = this._pauseMenus.hasEntity() || this._settingsMenus.hasEntity();
        const choosing = phase === SwarmPhase.Choosing && !menuOpen;
        this._aimsAtPointer = input.actionHeld(actions.fireAtPointer);
        this._bombPressed = phase === SwarmPhase.Playing && !menuOpen && input.actionPressed(actions.bomb);
        this._restartPressed = phase === SwarmPhase.GameOver && (takeRestartRequest(this.world) || (!menuOpen && this.world.resources.getOrCreate(SwarmRunRequests).restartKeyAccepted && input.actionPressed(actions.restart)));
        this._augmentChoice = choosing ? this.chosenAugment(input, state.augmentChoices) : NO_AUGMENT_CHOICE;
        if (!choosing) this._cardPresses.forget();
        this._rerollPressed = choosing && input.actionPressed(actions.reroll);
        this._skipPressed = choosing && input.actionPressed(actions.skipAugment);
        const options = this.world.resources.tryGet(SwarmRunOptions);
        this._shipChoice = options?.ship ?? NO_RUN_OPTION_CHOICE;
        this._difficultyChoice = options?.difficulty ?? NO_RUN_OPTION_CHOICE;
        if (this._aimsAtPointer) pointerWorldPositionInto(this._pointer, this.world.resources.get(SwarmArena).view, input.pointerX, input.pointerY);
        this._localOwner = localGhostOwnerOf(this.world);
        this._ships.stream(COMMAND_ROWS, INCLUDING_DISABLED).consume(({command, owner}) => this.write(command, owner?.connectionId ?? NO_GHOST_OWNER));
    }

    private write(command: ShipCommand, ownerId: number): typeof Unchanged | undefined {
        if (ownerId !== this._localOwner) return Unchanged;
        const pressed = this._aimsAtPointer || this._bombPressed || this._restartPressed || this._rerollPressed || this._skipPressed || this._augmentChoice !== NO_AUGMENT_CHOICE;
        if (!pressed && command.ship === this._shipChoice && command.difficulty === this._difficultyChoice) return Unchanged;
        if (this._aimsAtPointer) {
            command.aimXUnits = this._pointer.x;
            command.aimYUnits = this._pointer.y;
        }
        if (this._bombPressed) command.bombPresses += NEXT_PRESS;
        if (this._restartPressed) command.restartPresses += NEXT_PRESS;
        if (this._rerollPressed) command.rerollPresses += NEXT_PRESS;
        if (this._skipPressed) command.skipPresses += NEXT_PRESS;
        if (this._augmentChoice !== NO_AUGMENT_CHOICE) {
            command.augmentChoice = this._augmentChoice;
            command.augmentPresses += NEXT_PRESS;
        }
        command.ship = this._shipChoice;
        command.difficulty = this._difficultyChoice;
        return undefined;
    }

    private chosenAugment(input: Input, offered: readonly Int[]): number {
        const panel = this._augmentPanels.tryGetSingleton({choice: SwarmAugmentChoice})?.choice;
        const clicked = this._cardPresses.clickedChoice(this.world, panel === undefined ? NO_CARDS : augmentCardsIn(panel), offered);
        const pressed = this.pressedChoice(input, offered.length);
        return pressed === NO_AUGMENT_CHOICE ? clicked : pressed;
    }

    private pressedChoice(input: Input, offered: number): number {
        const actions = this._choiceActions;
        if (offered > actions.length) {
            throw new Error(`SwarmConfig.augments.choices offers ${offered} augments but there are only ${actions.length} choice actions: lower "choices" in ${SWARM_CONFIG_FILE}`);
        }
        for (let choice = 0; choice < offered; choice++) if (input.actionPressed(actions[choice])) return choice;
        return NO_AUGMENT_CHOICE;
    }
}
