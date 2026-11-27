import {ClusteredBvh as EngineBvh} from "../../src/engine/physics/bvh/clusteredBvh";
import type {PairList} from "../../src/engine/physics/bvh/pairList";
import type {Broadphase} from "./broadphase";
import {ColliderSet} from "./colliderSet";
import {shapesOverlap, sphereOverlapsItem} from "./shapeTests";

export const CLUSTERED_BVH_NAME = "clustered BVH";

export class ClusteredBvh implements Broadphase {
    private readonly bvh: EngineBvh;
    private set = new ColliderSet();
    private items = new Int32Array(0);
    private lastWasFull = false;

    public constructor(windowRadius: number, rebuildAreaFactor: number, public readonly name = CLUSTERED_BVH_NAME) {
        this.bvh = new EngineBvh(windowRadius, rebuildAreaFactor);
    }

    public prepare(): void {
    }

    public build(set: ColliderSet): void {
        const replaced = set !== this.set || set.count !== this.bvh.leaves;
        this.set = set;
        this.lastWasFull = replaced || !this.bvh.refitStillTight(set.bounds);
        if (!this.lastWasFull) return;
        if (this.items.length < set.count) this.items = Int32Array.from({length: set.count}, (_, item) => item);
        this.bvh.rebuild(set.bounds, this.items, set.count);
    }

    public lastBuildWasFull(): boolean {
        return this.lastWasFull;
    }

    public pairs(out: PairList): number {
        this.bvh.candidatePairsInto(out);
        const set = this.set, pairA = out.pairA, pairB = out.pairB;
        let kept = 0;
        for (let k = 0; k < out.pairCount; k++) {
            const a = pairA[k], b = pairB[k];
            if (!shapesOverlap(set, a, b)) continue;
            pairA[kept] = a;
            pairB[kept] = b;
            kept++;
        }
        out.truncate(kept);
        return kept;
    }

    public overlapSphere(x: number, y: number, z: number, radius: number, hits: Int32Array): number {
        const found = this.bvh.candidatesInAabb(x - radius, y - radius, z - radius, x + radius, y + radius, z + radius);
        const candidates = this.bvh.candidates, set = this.set;
        let hitCount = 0;
        for (let k = 0; k < found; k++) {
            const item = candidates[k];
            if (sphereOverlapsItem(set, item, x, y, z, radius)) hits[hitCount++] = item;
        }
        return hitCount;
    }
}
