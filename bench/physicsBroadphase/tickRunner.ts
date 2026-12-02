import type {Broadphase} from "./broadphase";
import {PairList} from "../../src/engine/physics/bvh/pairList";
import {RANDOM_QUERY_COUNT, RANDOM_QUERY_RADIUS_UNITS} from "./scenes";
import type {Scene} from "./scenes";

export const PHASE_BUILD = 0, PHASE_PAIRS = 1, PHASE_SWARM_QUERIES = 2, PHASE_RANDOM_QUERIES = 3, PHASE_COUNT = 4;

export class TickRunner {
    public readonly pairs = new PairList();
    public readonly phaseMs = new Float64Array(PHASE_COUNT);
    public pairTotal = 0;
    public hitTotal = 0;
    public ticks = 0;
    public fullBuilds = 0;
    public refitTicks = 0;
    public refitMs = 0;
    private hits = new Int32Array(0);

    public reset(): void {
        this.phaseMs.fill(0);
        this.pairTotal = 0;
        this.hitTotal = 0;
        this.ticks = 0;
        this.fullBuilds = 0;
        this.refitTicks = 0;
        this.refitMs = 0;
    }

    public tick(scene: Scene, broadphase: Broadphase): void {
        scene.step();
        if (this.hits.length < scene.set.count) this.hits = new Int32Array(scene.set.count);
        const phaseMs = this.phaseMs;
        broadphase.prepare(scene.set);
        const started = performance.now();
        broadphase.build(scene.set);
        const built = performance.now();
        this.pairTotal += broadphase.pairs(this.pairs);
        const paired = performance.now();
        this.hitTotal += this.swarmQueryHits(scene, broadphase);
        const swarmQueried = performance.now();
        this.hitTotal += this.randomQueryHits(scene, broadphase);
        const randomQueried = performance.now();
        phaseMs[PHASE_BUILD] += built - started;
        phaseMs[PHASE_PAIRS] += paired - built;
        phaseMs[PHASE_SWARM_QUERIES] += swarmQueried - paired;
        phaseMs[PHASE_RANDOM_QUERIES] += randomQueried - swarmQueried;
        this.ticks++;
        if (broadphase.lastBuildWasFull()) this.fullBuilds++;
        else {
            this.refitTicks++;
            this.refitMs += built - started;
        }
    }

    private swarmQueryHits(scene: Scene, broadphase: Broadphase): number {
        const queries = scene.swarmQueriesOrNull;
        if (queries === null) return 0;
        const set = scene.set, hits = this.hits, ship = queries.ship;
        let found = 0;
        for (let b = 0; b < queries.bulletCount; b++) {
            const i = queries.firstBullet + b;
            found += broadphase.overlapSphere(set.x[i], set.y[i], set.z[i], queries.bulletRadiusUnits, hits);
        }
        found += broadphase.overlapSphere(set.x[ship], set.y[ship], set.z[ship], queries.shipRadiusUnits, hits);
        found += broadphase.overlapSphere(set.x[ship], set.y[ship], set.z[ship], queries.bombRadiusUnits, hits);
        return found;
    }

    private randomQueryHits(scene: Scene, broadphase: Broadphase): number {
        const points = scene.queries, hits = this.hits;
        let found = 0;
        for (let q = 0; q < RANDOM_QUERY_COUNT; q++) {
            found += broadphase.overlapSphere(points.x[q], points.y[q], points.z[q], RANDOM_QUERY_RADIUS_UNITS, hits);
        }
        return found;
    }
}
