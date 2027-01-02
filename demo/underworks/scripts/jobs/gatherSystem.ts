import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {InteractionRules, InteractionSystem, Interactor, ticksOf} from "@jsengine/engine/interaction";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {InterpolatedGhost, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {JobsConfig} from "../../generated/resources";
import {GroundTool} from "../diggers/diggerComponents";
import {facingAlong} from "../diggers/diggerWalkSystem";
import {isEmptied, rememberEmptied} from "./emptiedHeaps";
import {GatheredItem, giveGathered} from "./gathering";
import {gatherTicksOf, stepGathering} from "./glintChase";
import type {GatherMoment, GatherStrike} from "./glintChase";
import {HeapPlaces} from "./heapPlaces";
import type {HeapPlace} from "./heapPlaces";
import {EmptiedHeaps, Gathered, GlintChase, NO_HEAP, Strike, StrikeResult, Worker} from "./jobComponents";
import {jobOf} from "./jobList";

export const GATHERS_SCRAP = "gatherScrap";
const AT_THE_HEAP = 0;
const NO_BONUS = 0;
const NO_PIECES = 0;
const WORKER_ROWS = {read: {interactor: Interactor, worker: Worker, position: LocalPosition}, write: {chase: GlintChase, emptied: EmptiedHeaps, strike: Strike, gathered: Gathered, tool: GroundTool}};

function momentAt(tick: number, heap: HeapPlace | undefined, {wasHeld: isHeld, isPressed}: Readonly<Interactor>, {x, y}: Readonly<Pick<LocalPosition, "x" | "y">>): GatherMoment {
    if (heap === undefined) return {tick, heap: NO_HEAP, isHeld, isPressed, xFromHeap: AT_THE_HEAP, yFromHeap: AT_THE_HEAP, coreUnits: AT_THE_HEAP};
    return {tick, heap: heap.number, isHeld, isPressed, xFromHeap: x - heap.x, yFromHeap: y - heap.y, coreUnits: heap.coreUnits};
}

function recordStrike(strike: Strike, {result, at, pieces}: GatherStrike, heap: HeapPlace, tick: number, standsTicks: number): void {
    strike.tick = tick;
    strike.standsUntilTick = tick + standsTicks;
    strike.result = result;
    strike.x = heap.x + at.x;
    strike.y = heap.y + at.y;
    strike.freedPiece = pieces > NO_PIECES;
}

export class GatherSystem extends System {
    private readonly _workers = this.createEntityQuery([Interactor, Worker, LocalPosition, GlintChase, EmptiedHeaps, Strike, Gathered, GroundTool], [InterpolatedGhost]);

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
        const heaps = resources.getOrCreate(HeapPlaces), ticksPerSecond = MS_PER_SECOND / loopTiming.tickDeltaMs, ticks = gatherTicksOf(rules, ticksPerSecond);
        this._workers.stream(WORKER_ROWS).consume(({interactor, worker, position, chase, emptied, strike, gathered, tool}) => {
            const job = jobOf(config, worker.job), heap = job?.activity === GATHERS_SCRAP ? heaps.at(interactor.spot) : undefined;
            const struck = stepGathering(chase, momentAt(tick, heap, interactor, position), rules, ticks, job?.bestBonus ?? NO_BONUS);
            if (struck === undefined || heap === undefined) return;
            recordStrike(strike, struck, heap, tick, ticksOf(struck.result === StrikeResult.Perfect ? rules.standsAfterPerfectMs : rules.standsAfterStrikeMs, ticksPerSecond));
            tool.facing = facingAlong(heap.x - position.x, heap.y - position.y);
            giveGathered(gathered, GatheredItem.Scrap, struck.scrap);
            giveGathered(gathered, GatheredItem.PipePiece, struck.pieces);
            if (struck.emptiesHeap) rememberEmptied(emptied, heap.number, tick + ticksOf(rules.heapReturnsAfterMs, ticksPerSecond));
        });
    }

    private hasSomethingFor(person: Entity, spot: Entity): boolean {
        const heap = this.world.resources.getOrCreate(HeapPlaces).at(spot), emptied = this.entityManager.getComponent<EmptiedHeaps>(person, EmptiedHeaps);
        return heap === undefined || emptied === undefined || !isEmptied(emptied, heap.number, this.world.resources.get(PredictionTick).tick);
    }
}
