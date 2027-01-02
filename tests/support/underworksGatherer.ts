import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {MS_PER_SECOND, Vec} from "../../src/engine/math";
import {GhostOwner, localGhostOwnerOf, PredictionTick} from "../../src/engine/network";
import {LocalPosition, LocalToWorld} from "../../src/engine/translation";
import {JobsConfig, UnderworksConfig} from "../../demo/underworks/generated/resources";
import {gathererPush} from "../../demo/underworks/scripts/jobs/bots/gathererBot";
import type {BotCare} from "../../demo/underworks/scripts/jobs/bots/gathererBot";
import {isEmptied} from "../../demo/underworks/scripts/jobs/emptiedHeaps";
import {gatherTicksOf} from "../../demo/underworks/scripts/jobs/glintChase";
import {HeapPlaces} from "../../demo/underworks/scripts/jobs/heapPlaces";
import {EmptiedHeaps, Gathered, GlintChase, Strike, ToolPeg, Worker} from "../../demo/underworks/scripts/jobs/jobComponents";
import {jobNumberOf} from "../../demo/underworks/scripts/jobs/jobList";
import type {ScriptedInput} from "./demoFrameHashScripts";

export const GATHERER = "gatherer";
export const GATHERER_JOB = 1;
export const BUILDER_JOB = 2;

const LEAST_PUSH = 0.38;
const NOWHERE = {x: 0, y: 0};
const WORKER_ROWS = {read: {owner: GhostOwner, worker: Worker, chase: GlintChase, emptied: EmptiedHeaps, strike: Strike, gathered: Gathered, position: LocalPosition}};

export interface WorkerView {
    readonly owner: number;
    readonly job: number;
    readonly x: number;
    readonly y: number;
    readonly chase: GlintChase;
    readonly emptied: EmptiedHeaps;
    readonly strike: Strike;
    readonly gathered: Gathered;
}

export function workersIn(world: World): WorkerView[] {
    const query = new EntityQuery(world, [GhostOwner, Worker, GlintChase, EmptiedHeaps, Strike, Gathered, LocalPosition]), workers: WorkerView[] = [];
    query.stream(WORKER_ROWS).forEach(({owner, worker, chase, emptied, strike, gathered, position}) => workers.push({
        owner: owner.connectionId, job: worker.job, x: position.x, y: position.y,
        chase: Object.assign(new GlintChase(), chase), emptied: Object.assign(new EmptiedHeaps(), emptied), strike: Object.assign(new Strike(), strike), gathered: Object.assign(new Gathered(), gathered),
    }));
    query.dispose();
    return workers;
}

export function workerOf(world: World, owner: number): WorkerView | undefined {
    return workersIn(world).find(worker => worker.owner === owner);
}

function pegOf(world: World, job: string): {readonly x: number, readonly y: number} {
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
    const obstacles = resources.getOrCreate(HeapPlaces).all, {x, y, uses} = gathererPush({
        tick, x: own.x, y: own.y, hasPick: own.job === jobNumberOf(jobs, GATHERER), pegX: peg.x, pegY: peg.y, bodyRadiusUnits: resources.get(UnderworksConfig).walk.bodyRadiusUnits,
        bestTicks: gatherTicksOf(jobs.gathering, MS_PER_SECOND / loopTiming.tickDeltaMs).best, obstacles, heaps: obstacles.filter(({number}) => !isEmptied(own.emptied, number, tick)), chase: own.chase,
    }, care);
    return [x > LEAST_PUSH && Key.D, x < -LEAST_PUSH && Key.A, y > LEAST_PUSH && Key.S, y < -LEAST_PUSH && Key.W, uses && Key.E].filter(key => key !== false);
}

export function gatherAStep(world: World, keys: ScriptedInput, care: BotCare): void {
    keys.hold(gatherKeysIn(world, care));
}
