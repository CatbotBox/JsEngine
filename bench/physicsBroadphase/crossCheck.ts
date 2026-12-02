import type {Broadphase} from "./broadphase";
import {PairList} from "../../src/engine/physics/bvh/pairList";
import {BruteForce} from "./bruteForce";
import {RANDOM_QUERY_RADIUS_UNITS} from "./scenes";
import type {Scene, SceneSpec} from "./scenes";

const CROSS_CHECK_ITEMS = 2_000;
const CROSS_CHECK_TICKS = 3;
const CROSS_CHECK_QUERIES = 200;
const FULL_SCALE = 1;
const CHECKSUM_MIX_A = 0x9e3779b1, CHECKSUM_MIX_B = 0x85ebca77;

function sortedPairKeys(pairs: PairList, itemCount: number, name: string): Float64Array {
    const keys = new Float64Array(pairs.pairCount);
    for (let k = 0; k < pairs.pairCount; k++) {
        const a = pairs.pairA[k], b = pairs.pairB[k];
        if (a >= b) throw new Error(`${name}: pair (${a}, ${b}) is not ordered a < b`);
        keys[k] = a * itemCount + b;
    }
    return keys.sort();
}

function sortedHits(broadphase: Broadphase, x: number, y: number, z: number, radius: number, hits: Int32Array): Int32Array {
    return hits.slice(0, broadphase.overlapSphere(x, y, z, radius, hits)).sort();
}

function expectSame(got: ArrayLike<number>, expected: ArrayLike<number>, what: string): void {
    const same = got.length === expected.length && Array.prototype.every.call(got, (v: number, i: number) => v === expected[i]);
    if (!same) throw new Error(`${what}: got ${got.length} entries, brute force ${expected.length}`);
}

function querySpheres(scene: Scene): number[][] {
    const spheres: number[][] = [];
    const points = scene.queries, set = scene.set, swarm = scene.swarmQueriesOrNull;
    for (let q = 0; q < CROSS_CHECK_QUERIES; q++) spheres.push([points.x[q], points.y[q], points.z[q], RANDOM_QUERY_RADIUS_UNITS]);
    if (swarm === null) return spheres;
    const ship = swarm.ship;
    for (let b = 0; b < swarm.bulletCount; b++) {
        const i = swarm.firstBullet + b;
        spheres.push([set.x[i], set.y[i], set.z[i], swarm.bulletRadiusUnits]);
    }
    spheres.push([set.x[ship], set.y[ship], set.z[ship], swarm.shipRadiusUnits]);
    spheres.push([set.x[ship], set.y[ship], set.z[ship], swarm.bombRadiusUnits]);
    return spheres;
}

function checkAgainstBruteForce(spec: SceneSpec, contenders: Broadphase[]): string {
    const scene = spec.create(Math.min(FULL_SCALE, CROSS_CHECK_ITEMS / spec.fullItemCount));
    const brute = new BruteForce(), pairs = new PairList(), set = scene.set;
    const hits = new Int32Array(set.count);
    let pairCount = 0, hitCount = 0;
    for (let tick = 0; tick < CROSS_CHECK_TICKS; tick++) {
        scene.step();
        brute.build(set);
        brute.pairs(pairs);
        const expectedPairs = sortedPairKeys(pairs, set.count, brute.name);
        const spheres = querySpheres(scene);
        const expectedHits = spheres.map(([x, y, z, r]) => sortedHits(brute, x, y, z, r, hits));
        pairCount += expectedPairs.length;
        for (const contender of contenders) {
            contender.prepare(set);
            contender.build(set);
            contender.pairs(pairs);
            expectSame(sortedPairKeys(pairs, set.count, contender.name), expectedPairs, `${spec.name} ${contender.name} pairs, tick ${tick}`);
            spheres.forEach(([x, y, z, r], q) => {
                expectSame(sortedHits(contender, x, y, z, r, hits), expectedHits[q], `${spec.name} ${contender.name} query ${q}, tick ${tick}`);
            });
        }
        hitCount += expectedHits.reduce((sum, h) => sum + h.length, 0);
    }
    return `${set.count} items x ${CROSS_CHECK_TICKS} ticks = brute force (${pairCount} pairs, ${hitCount} query hits)`;
}

function pairChecksum(pairs: PairList): number {
    let sum = 0;
    for (let k = 0; k < pairs.pairCount; k++) {
        sum = (sum + (Math.imul(pairs.pairA[k], CHECKSUM_MIX_A) ^ Math.imul(pairs.pairB[k], CHECKSUM_MIX_B))) >>> 0;
    }
    return sum;
}

function checkFullSizeAgreement(spec: SceneSpec, contenders: Broadphase[]): string {
    const scene = spec.create(FULL_SCALE), pairs = new PairList();
    let summary = "";
    for (let tick = 0; tick < CROSS_CHECK_TICKS; tick++) {
        scene.step();
        const results = contenders.map(contender => {
            contender.prepare(scene.set);
            contender.build(scene.set);
            const count = contender.pairs(pairs);
            return {name: contender.name, count, checksum: pairChecksum(pairs)};
        });
        const first = results[0];
        for (const r of results) {
            if (r.count !== first.count || r.checksum !== first.checksum) {
                throw new Error(`${spec.name} full size tick ${tick}: ${r.name} ${r.count} pairs #${r.checksum}, ${first.name} ${first.count} pairs #${first.checksum}`);
            }
        }
        summary = `${scene.set.count} items, ${first.count} pairs agree across ${contenders.length}`;
    }
    return summary;
}

export function crossCheck(spec: SceneSpec, contenders: Broadphase[]): string {
    return `PASS ${spec.name}: ${checkAgainstBruteForce(spec, contenders)}; full size ${checkFullSizeAgreement(spec, contenders)}`;
}
