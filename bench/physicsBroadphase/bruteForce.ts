import type {PairList} from "../../src/engine/physics/bvh/pairList";
import type {Broadphase} from "./broadphase";
import {ColliderSet} from "./colliderSet";
import {itemsOverlap, sphereOverlapsItem} from "./shapeTests";

const FULL_BUILD = true;

export class BruteForce implements Broadphase {
    public readonly name = "brute force";
    private set = new ColliderSet();

    public prepare(): void {
    }

    public build(set: ColliderSet): void {
        this.set = set;
    }

    public lastBuildWasFull(): boolean {
        return FULL_BUILD;
    }

    public pairs(out: PairList): number {
        out.clear();
        const set = this.set, count = set.count;
        for (let a = 0; a < count; a++) {
            for (let b = a + 1; b < count; b++) if (itemsOverlap(set, a, b)) out.push(a, b);
        }
        return out.pairCount;
    }

    public overlapSphere(x: number, y: number, z: number, radius: number, hits: Int32Array): number {
        const set = this.set;
        let found = 0;
        for (let item = 0; item < set.count; item++) if (sphereOverlapsItem(set, item, x, y, z, radius)) hits[found++] = item;
        return found;
    }
}
