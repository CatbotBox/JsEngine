import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {InteractionRules, InteractionSystem, Interactor, ticksOf} from "@jsengine/engine/interaction";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {ItemContainer, itemKindsOf, Items} from "@jsengine/engine/items";
import {ActionInput, actionInputHeld, GhostOwner, InterpolatedGhost, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {JobsConfig, PipesConfig} from "../../generated/resources";
import {ItemId} from "../belongings/itemNames";
import {tellRefusal} from "../belongings/notices";
import {belongingsOf} from "../belongings/ownBelongings";
import {Worker} from "../jobs/jobComponents";
import {jobOf} from "../jobs/jobList";
import {isServing, playsAlone} from "../session";
import {fittingTurns} from "./pipeBreaking";
import {PipeHand, PipePart, PipePlace, PipeShape, PipeWork, PipeWorkStage} from "./pipeComponents";
import {laidPipeAt, placeNumberOf} from "./pipePlaces";
import {shapeAfter, TURNS_AROUND} from "./pipeShapes";
import type {PipeCell} from "./steamFlow";

export const LAYS_PIPES = "layPipes";
const ONE_TURN = 1;
const NO_PIECES = 0;
const WORKER_ROWS = {read: {interactor: Interactor, input: ActionInput, worker: Worker, owner: GhostOwner}, write: {hand: PipeHand}};
const FITS_PIPES = "fitsPipes";
const HAND_PLACE = 0;
const PLACE_ROWS = {read: {place: PipePlace}};
const WORK_ROWS = {read: {work: PipeWork}};
const WITH_ENTITIES = {includeEntity: true} as const;

interface Laying {
    readonly hand: PipeHand;
    readonly person: Entity;
    readonly connectionId: number;
}

export class LayPipesSystem extends System {
    private readonly _workers = this.createEntityQuery([Interactor, ActionInput, Worker, GhostOwner, PipeHand], [InterpolatedGhost]);
    private readonly _places = this.createEntityQuery([PipePlace]);
    private readonly _works = this.createEntityQuery([PipeWork]);
    private _actions!: ProjectInputActions;
    private _tick = 0;
    private _decides = false;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [InteractionSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireResourceForUpdate(PipesConfig);
        this.requireAnyForUpdate(this._workers);
        this._actions = projectInputActionsOf(this.world);
        this.world.resources.getOrCreate(InteractionRules).add((person, spot) => this.mayUse(person, spot));
    }

    public onUpdate(): void {
        const {resources} = this.world, jobs = resources.get(JobsConfig);
        this._tick = resources.get(PredictionTick).tick;
        this._decides = isServing(this.world) || playsAlone(this.world);
        this._workers.stream(WORKER_ROWS, WITH_ENTITIES).consume(({entity, interactor, input, worker, owner: {connectionId}, hand}) => {
            const choosesNow = actionInputHeld(input, this._actions.choose), chooses = choosesNow && !hand.wasChoosing, laying = {hand, person: entity, connectionId};
            hand.wasChoosing = choosesNow;
            if (interactor.isPressed) this.useSpot(interactor.spot, laying);
            if (jobOf(jobs, worker.job)?.activity !== LAYS_PIPES) return;
            const place = this.entityManager.getComponent<PipePlace>(interactor.spot, PipePlace), isGap = place?.part === PipePart.Gap;
            if (chooses) hand.chosen = shapeAfter(hand.chosen);
            if (place === undefined || !isGap) return;
            const laid = laidPipeAt(place, hand);
            if (chooses && laid.shape !== PipeShape.None) this.lay(place, hand.chosen, laid.turns, laying);
            else if (interactor.isPressed && laid.shape !== PipeShape.None) this.lay(place, laid.shape, (laid.turns + ONE_TURN) % TURNS_AROUND, laying);
            else if (interactor.isPressed && this.takesPiece(place.work, entity)) this.lay(place, hand.chosen, this.firstTurns(place, hand, entity), laying);
        });
    }

    private firstTurns(place: Readonly<PipePlace>, hand: PipeHand, person: Entity): number {
        const held = belongingsOf(this.world, person)?.worn.at(HAND_PLACE);
        if (held === undefined || itemKindsOf(this.world).kindOf(held.kind)?.abilities.includes(FITS_PIPES) !== true) return hand.turns;
        const cells: PipeCell[] = [];
        this._places.stream(PLACE_ROWS).consume(({place: each}) => {
            if (each.work !== place.work) return;
            const {shape, turns} = laidPipeAt(each, hand);
            cells.push({column: each.column, row: each.row, part: each.part, shape, turns});
        });
        return fittingTurns(hand.chosen, place, cells);
    }

    private useSpot(spot: Entity, {person, connectionId}: Laying): void {
        if (!this._decides) return;
        const place = this.entityManager.getComponent<PipePlace>(spot, PipePlace);
        if (this.entityManager.getComponent<PipeWork>(spot, PipeWork) !== undefined) this.fillCrate(spot, person, connectionId);
        if (place?.part !== PipePart.Valve) return;
        const work = this.workNumbered(place.work);
        if (work?.stage !== PipeWorkStage.Broken) return;
        work.stage = PipeWorkStage.Steaming;
        work.stageTick = this._tick;
    }

    private fillCrate(crate: Entity, person: Entity, connectionId: number): void {
        const items = this.world.resources.tryGet(Items), bag = belongingsOf(this.world, person)?.bag, into = this.entityManager.getComponent<ItemContainer>(crate, ItemContainer);
        if (items === undefined || bag === undefined || into === undefined || !items.isOpen(into)) return;
        tellRefusal(this.world, connectionId, items.together(() => {
            for (let place = 0; place < bag.placeCount; place++) {
                const refusal = bag.at(place).kind === ItemId.PipePiece ? items.move({from: bag, place, to: into}) : undefined;
                if (refusal !== undefined) return refusal;
            }
            return undefined;
        }));
    }

    private takesPiece(workNumber: number, person: Entity): boolean {
        const bag = belongingsOf(this.world, person)?.bag, crate = this.crateOf(workNumber);
        if (!this._decides) return (bag?.countOf(ItemId.PipePiece) ?? NO_PIECES) > NO_PIECES || (this.workNumbered(workNumber)?.pieces ?? NO_PIECES) > NO_PIECES;
        const items = this.world.resources.tryGet(Items);
        if (items === undefined || bag === undefined || !items.isOpen(bag)) return false;
        if (items.useUp(bag, {kind: ItemId.PipePiece}) === undefined) return true;
        return crate !== undefined && items.isOpen(crate) && items.useUp(crate, {kind: ItemId.PipePiece}) === undefined;
    }

    private lay(place: PipePlace, shape: PipeShape, turns: number, {hand, connectionId}: Laying): void {
        hand.place = placeNumberOf(place);
        hand.shape = shape;
        hand.turns = turns;
        hand.changedTick = this._tick;
        if (!this._decides) return;
        const {resources, loopTiming} = this.world;
        place.shape = shape;
        place.turns = turns;
        place.changedTick = this._tick;
        place.worker = connectionId;
        place.heldUntilTick = this._tick + ticksOf(resources.get(PipesConfig).heldForMs, MS_PER_SECOND / loopTiming.tickDeltaMs);
    }

    private mayUse(person: Entity, spot: Entity): boolean {
        const entities = this.entityManager, place = entities.getComponent<PipePlace>(spot, PipePlace);
        if (entities.hasComponent(spot, PipeWork)) return (belongingsOf(this.world, person)?.bag.countOf(ItemId.PipePiece) ?? NO_PIECES) > NO_PIECES;
        if (place === undefined) return true;
        if (place.part === PipePart.Valve) return this.workNumbered(place.work)?.stage === PipeWorkStage.Broken;
        const isOthers = place.worker !== entities.getComponent<GhostOwner>(person, GhostOwner)?.connectionId;
        return !place.isLocked && !(isOthers && this.world.resources.get(PredictionTick).tick < place.heldUntilTick);
    }

    private crateEntityOf(number: number): Entity | undefined {
        let found: Entity | undefined;
        this._works.stream(WORK_ROWS, WITH_ENTITIES).consume(({entity, work}) => {
            if (work.work === number) found = entity;
        });
        return found;
    }

    private crateOf(number: number): ItemContainer | undefined {
        const entity = this.crateEntityOf(number);
        return entity === undefined ? undefined : this.entityManager.getComponent<ItemContainer>(entity, ItemContainer);
    }

    private workNumbered(number: number): PipeWork | undefined {
        const entity = this.crateEntityOf(number);
        return entity === undefined ? undefined : this.entityManager.getComponent<PipeWork>(entity, PipeWork);
    }
}
