import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {ItemContainer} from "../../src/engine/items";
import {MS_PER_SECOND, Vec} from "../../src/engine/math";
import {GhostOwner, localGhostOwnerOf, PredictionTick} from "../../src/engine/network";
import {LocalPosition, LocalToWorld} from "../../src/engine/translation";
import {JobsConfig, MmoConfig} from "../../demo/mmo/generated/resources";
import {ItemId} from "../../demo/mmo/scripts/belongings/itemNames";
import {Station} from "../../demo/mmo/scripts/crafting/craftComponents";
import {gathererPush} from "../../demo/mmo/scripts/jobs/bots/gathererBot";
import type {BotCare} from "../../demo/mmo/scripts/jobs/bots/gathererBot";
import {isEmptied} from "../../demo/mmo/scripts/jobs/emptiedHeaps";
import {gatherTicksOf} from "../../demo/mmo/scripts/jobs/glintChase";
import {WorkSpots} from "../../demo/mmo/scripts/jobs/workSpots";
import {EmptiedHeaps, GlintChase, Strike, ToolPeg, Worker} from "../../demo/mmo/scripts/jobs/jobComponents";
import {jobNumberOf} from "../../demo/mmo/scripts/jobs/jobList";
import type {ScriptedInput} from "./demoFrameHashScripts";

export const GATHERER = "gatherer";
export const GATHERER_JOB = 1;
export const BUILDER_JOB = 2;
export const CRAFTER_JOB = 3;

const LEAST_PUSH = 0.38;
const NOWHERE = {x: 0, y: 0};
const WORKER_ROWS = {read: {owner: GhostOwner, worker: Worker, chase: GlintChase, emptied: EmptiedHeaps, strike: Strike, bag: ItemContainer, position: LocalPosition}};

export interface GatheredCounts {
    readonly scrap: number;
    readonly pipePieces: number;
}

function countIn({places}: {readonly places: readonly {readonly kind: string, readonly count: number}[]}, item: ItemId): number {
    return places.reduce((sum, {kind, count}) => kind === item ? sum + count : sum, 0);
}

export interface WorkerView {
    readonly owner: number;
    readonly job: number;
    readonly x: number;
    readonly y: number;
    readonly chase: GlintChase;
    readonly emptied: EmptiedHeaps;
    readonly strike: Strike;
    readonly gathered: GatheredCounts;
}

export function workersIn(world: World): WorkerView[] {
    const query = new EntityQuery(world, [GhostOwner, Worker, GlintChase, EmptiedHeaps, Strike, ItemContainer, LocalPosition]), workers: WorkerView[] = [];
    query.stream(WORKER_ROWS).forEach(({owner, worker, chase, emptied, strike, bag, position}) => workers.push({
        owner: owner.connectionId, job: worker.job, x: position.x, y: position.y,
        chase: Object.assign(new GlintChase(), chase), emptied: Object.assign(new EmptiedHeaps(), emptied), strike: Object.assign(new Strike(), strike), gathered: {scrap: countIn(bag, ItemId.Scrap), pipePieces: countIn(bag, ItemId.PipePiece)},
    }));
    query.dispose();
    return workers;
}

export function workerOf(world: World, owner: number): WorkerView | undefined {
    return workersIn(world).find(worker => worker.owner === owner);
}

export function pegOf(world: World, job: string): {readonly x: number, readonly y: number} {
    const query = new EntityQuery(world, [ToolPeg, LocalToWorld]);
    let place = NOWHERE;
    query.stream({read: {peg: ToolPeg, at: LocalToWorld}}).forEach(({peg, at}) => {
        if (peg.job === job) place = {x: Vec.x(at.position), y: Vec.y(at.position)};
    });
    query.dispose();
    return place;
}

export function gatherKeysIn(world: World, care: BotCare): readonly Key[] {
    const own = workerOf(world, localGhostOwnerOf(world)), {resources, loopTiming} = world;
    if (own === undefined) return [];
    const tick = resources.get(PredictionTick).tick, jobs = resources.get(JobsConfig), peg = pegOf(world, GATHERER);
    const obstacles = resources.getOrCreate(WorkSpots).all, {x, y, uses} = gathererPush({
        tick, x: own.x, y: own.y, hasPick: own.job === jobNumberOf(jobs, GATHERER), pegX: peg.x, pegY: peg.y, bodyRadiusUnits: resources.get(MmoConfig).walk.bodyRadiusUnits,
        bestTicks: gatherTicksOf(jobs.gathering, MS_PER_SECOND / loopTiming.tickDeltaMs).best, obstacles, heaps: obstacles.filter(({entity, number}) => world.entityManager.getComponent(entity, Station) === undefined && !isEmptied(own.emptied, number, tick)), chase: own.chase,
    }, care);
    return [x > LEAST_PUSH && Key.D, x < -LEAST_PUSH && Key.A, y > LEAST_PUSH && Key.S, y < -LEAST_PUSH && Key.W, uses && Key.E].filter(key => key !== false);
}

export function gatherAStep(world: World, keys: ScriptedInput, care: BotCare): void {
    keys.hold(gatherKeysIn(world, care));
}
