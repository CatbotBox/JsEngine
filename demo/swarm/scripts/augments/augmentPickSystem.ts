import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {NO_AUGMENT_CHOICE, Ship, ShipCommand} from "../player/shipComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import {presentsEffects} from "../session";
import {SwarmGameFlowSystem} from "../flow/gameFlowSystem";
import {offerAugments} from "./augmentOffers";
import {shipLoadoutOf, teamLoadoutOf} from "./shipLoadouts";
import {picksOf} from "./augmentPicks";
import {presentPickBursts} from "./pickBursts";
import type {ShipSpot} from "./pickBursts";

const MIN_LIVES = 1;
const ONE_PICK = 1;
const NO_QUEUED_OFFERS = 0;
const NO_REROLLS = 0;
const PICK_ROWS = {write: {command: ShipCommand}};
const REFILL_ROWS = {write: {ship: Ship}};
const SHIP_ROWS = {read: {ship: Ship, position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class AugmentPickSystem extends System {
    private _commands = this.createEntityQuery([Ship, ShipCommand]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _choice = NO_AUGMENT_CHOICE;
    private _rerollRequested = false;
    private _skipRequested = false;
    private _picking = false;
    private readonly _spots: ShipSpot[] = [];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmGameFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._commands);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        this._choice = NO_AUGMENT_CHOICE;
        this._rerollRequested = false;
        this._skipRequested = false;
        this._picking = state.phase === SwarmPhase.Choosing;
        this._commands.stream(PICK_ROWS).consume(({command}) => {
            const picked = command.augmentPresses !== command.appliedAugmentPresses;
            const rerolled = command.rerollPresses !== command.appliedRerollPresses;
            const skipped = command.skipPresses !== command.appliedSkipPresses;
            if (!picked && !rerolled && !skipped) return Unchanged;
            command.appliedAugmentPresses = command.augmentPresses;
            command.appliedRerollPresses = command.rerollPresses;
            command.appliedSkipPresses = command.skipPresses;
            if (!this._picking) return undefined;
            if (picked && this._choice === NO_AUGMENT_CHOICE) this._choice = command.augmentChoice;
            if (rerolled) this._rerollRequested = true;
            if (skipped) this._skipRequested = true;
            return undefined;
        });
        if (this._choice >= 0 && this._choice < state.augmentChoices.length) this.pick(state, this._choice);
        else if (this._rerollRequested && state.rerolls > NO_REROLLS) this.reroll(state);
        else if (this._skipRequested) this.skip(state);
    }

    private reroll(state: SwarmState): void {
        state.rerolls--;
        offerAugments(this.world, state, state.augmentChoices);
    }

    private skip(state: SwarmState): void {
        const augments = this.world.resources.get(SwarmConfig).augments;
        const raised = state.bombs + augments.skipBombs;
        state.bombs = augments.skipIgnoresBombCap ? raised : Math.max(state.bombs, Math.min(raised, teamLoadoutOf(this.world).maxBombs));
        this.offerNextOrResume(state);
    }

    private pick(state: SwarmState, choice: number): void {
        const config = this.world.resources.get(SwarmConfig);
        const index = state.augmentChoices[choice];
        const augment = config.augments.list[index];
        const maxBombsBefore = teamLoadoutOf(this.world).maxBombs;
        const picks = config.augments.list.map((_, augment) => picksOf(state.augmentPicks, augment));
        picks[index] += ONE_PICK;
        state.augmentPicks = picks;
        const team = teamLoadoutOf(this.world);
        state.lives = Math.min(team.maxLives, Math.max(MIN_LIVES, state.lives + augment.livesAdded));
        if (team.maxBombs < maxBombsBefore) state.bombs = Math.min(state.bombs, team.maxBombs);
        this.offerNextOrResume(state);
        this._ships.stream(REFILL_ROWS).consume(({ship}) => {
            ship.magazineShots = shipLoadoutOf(this.world, ship.model).magazineCapacity;
        });
        if (!presentsEffects(this.world)) return;
        this._spots.length = 0;
        this._ships.stream(SHIP_ROWS, WITH_ENTITIES).consume(({entity, ship}) => {
            this._spots.push({entity, x: ship.xUnits, y: ship.yUnits});
        });
        presentPickBursts(this.world, this._spots);
    }

    private offerNextOrResume(state: SwarmState): void {
        if (state.augmentOffersQueued > NO_QUEUED_OFFERS) {
            state.augmentOffersQueued--;
            offerAugments(this.world, state);
            return;
        }
        state.augmentChoices = [];
        state.phase = SwarmPhase.Playing;
    }
}
