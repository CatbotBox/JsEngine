import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {InteractionRules, InteractionSystem, Interactor, ticksOf} from "@jsengine/engine/interaction";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {itemKindsOf, Items} from "@jsengine/engine/items";
import {GhostOwner, InterpolatedGhost, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {JobsConfig} from "../../generated/resources";
import {canCarry} from "../belongings/carrying";
import {ItemId} from "../belongings/itemNames";
import {tellRefusal} from "../belongings/notices";
import {belongingsOf} from "../belongings/ownBelongings";
import {GroundTool} from "../diggers/diggerComponents";
import {facingAlong} from "../diggers/diggerWalkSystem";
import {steamHelps} from "../pipes/steamHelp";
import {isServing, playsAlone} from "../session";
import {isEmptied, rememberEmptied} from "./emptiedHeaps";
import {giveLoot, scrapBonusOf} from "./gathering";
import {gatherTicksOf, stepGathering} from "./glintChase";
import type {GatherMoment, GatherStrike, RhythmStrike} from "./glintChase";
import {WorkSpots} from "./workSpots";
import type {PlacedSpot} from "./workSpots";
import {EmptiedHeaps, GlintChase, NO_HEAP, NOTHING_GAINED, Strike, StrikeResult, Worker} from "./jobComponents";
import {jobOf} from "./jobList";

export const CRAFTS = "craft";
export const GATHERS_SCRAP = "gatherScrap";
const AT_THE_HEAP = 0;
const NO_BONUS = 0;
const WHOLE = 1;
const NO_PIECES = 0;
const WITH_ENTITIES = {includeEntity: true} as const;
const WORKER_ROWS = {read: {interactor: Interactor, owner: GhostOwner, worker: Worker, position: LocalPosition}, write: {chase: GlintChase, emptied: EmptiedHeaps, strike: Strike, tool: GroundTool}};

export function momentAt(tick: number, heap: PlacedSpot | undefined, {wasHeld: isHeld, isPressed}: Readonly<Interactor>, {x, y}: Readonly<Pick<LocalPosition, "x" | "y">>): GatherMoment {
    if (heap === undefined) return {tick, heap: NO_HEAP, isHeld, isPressed, xFromHeap: AT_THE_HEAP, yFromHeap: AT_THE_HEAP, coreUnits: AT_THE_HEAP};
    return {tick, heap: heap.number, isHeld, isPressed, xFromHeap: x - heap.x, yFromHeap: y - heap.y, coreUnits: heap.coreUnits};
}

export function recordStrike(strike: Strike, {result, at}: RhythmStrike, heap: PlacedSpot, tick: number, standsTicks: number, gained: number): void {
    strike.tick = tick;
    strike.standsUntilTick = tick + standsTicks;
    strike.result = result;
    strike.x = heap.x + at.x;
    strike.y = heap.y + at.y;
    strike.gained = gained;
}

export class GatherSystem extends System {
    private readonly _workers = this.createEntityQuery([Interactor, GhostOwner, Worker, LocalPosition, GlintChase, EmptiedHeaps, Strike, GroundTool], [InterpolatedGhost]);

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [InteractionSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireAnyForUpdate(this._workers);
        this.world.resources.getOrCreate(InteractionRules).add((person, spot) => this.hasSomethingFor(person, spot));
    }

    public onUpdate(): void {
        const {resources, loopTiming} = this.world, config = resources.get(JobsConfig), {gathering: rules} = config, {tick} = resources.get(PredictionTick);
        const decides = isServing(this.world) || playsAlone(this.world), heaps = resources.getOrCreate(WorkSpots), ticksPerSecond = MS_PER_SECOND / loopTiming.tickDeltaMs, ticks = gatherTicksOf(rules, ticksPerSecond);
        this._workers.stream(WORKER_ROWS, WITH_ENTITIES).consume(({entity, interactor, owner, worker, position, chase, emptied, strike, tool}) => {
            const job = jobOf(config, worker.job);
            if (job?.activity === CRAFTS) return;
            const heap = job?.activity === GATHERS_SCRAP ? heaps.at(interactor.spot) : undefined;
            const struck = stepGathering(chase, momentAt(tick, heap, interactor, position), rules, ticks, job?.bestBonus ?? NO_BONUS);
            if (struck === undefined || heap === undefined) return;
            recordStrike(strike, struck, heap, tick, ticksOf(struck.result === StrikeResult.Perfect ? rules.standsAfterPerfectMs : rules.standsAfterStrikeMs, ticksPerSecond), struck.pieces > NO_PIECES ? itemKindsOf(this.world).indexOf(ItemId.PipePiece) : NOTHING_GAINED);
            tool.facing = facingAlong(heap.x - position.x, heap.y - position.y);
            if (decides) this.give(entity, owner.connectionId, struck);
            if (struck.emptiesHeap) rememberEmptied(emptied, heap.number, tick + ticksOf(rules.heapReturnsAfterMs * (steamHelps(this.world, GATHERS_SCRAP) ? rules.steamShortens : WHOLE), ticksPerSecond));
        });
    }

    private give(person: Entity, connectionId: number, {scrap, pieces}: GatherStrike): void {
        const items = this.world.resources.tryGet(Items), belongings = belongingsOf(this.world, person);
        if (items === undefined || belongings === undefined || !items.isOpen(belongings.bag)) return;
        tellRefusal(this.world, connectionId, giveLoot(items, belongings, {scrap: scrap + scrapBonusOf(this.world, belongings), pieces}));
    }

    private hasSomethingFor(person: Entity, spot: Entity): boolean {
        const heap = this.world.resources.getOrCreate(WorkSpots).at(spot), emptied = this.entityManager.getComponent<EmptiedHeaps>(person, EmptiedHeaps);
        if (heap === undefined || emptied === undefined) return true;
        const bag = belongingsOf(this.world, person)?.bag;
        if (bag !== undefined && !canCarry(bag, itemKindsOf(this.world), ItemId.Scrap, this.world.resources.get(JobsConfig).gathering.scrapEachStrike)) return false;
        return !isEmptied(emptied, heap.number, this.world.resources.get(PredictionTick).tick);
    }
}
