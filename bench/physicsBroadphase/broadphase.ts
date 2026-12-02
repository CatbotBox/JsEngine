import type {PairList} from "../../src/engine/physics/bvh/pairList";
import type {ColliderSet} from "./colliderSet";

export interface Broadphase {
    readonly name: string;

    prepare(set: ColliderSet): void;

    build(set: ColliderSet): void;

    lastBuildWasFull(): boolean;

    pairs(out: PairList): number;

    overlapSphere(x: number, y: number, z: number, radius: number, hits: Int32Array): number;
}
