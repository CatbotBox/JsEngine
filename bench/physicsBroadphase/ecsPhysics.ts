import type {PairList} from "../../src/engine/physics/bvh/pairList";
import type {Broadphase} from "./broadphase";
import type {ColliderSet} from "./colliderSet";
import {EcsScene} from "./ecsScene";

export const ECS_PHYSICS_NAME = "ECS physics";

export class EcsPhysics implements Broadphase {
    public readonly name = ECS_PHYSICS_NAME;
    private sceneOrNull: EcsScene | null = null;
    private setOrNull: ColliderSet | null = null;
    private lastWasFull = false;

    public prepare(set: ColliderSet): void {
        if (set !== this.setOrNull) {
            this.sceneOrNull?.dispose();
            this.sceneOrNull = new EcsScene(set);
            this.setOrNull = set;
        } else this.sceneOrNull!.respawn();
        this.sceneOrNull!.writePositions();
    }

    public build(): void {
        const scene = this.sceneOrNull!, rebuildsBefore = scene.physics.broadphaseRebuilds;
        scene.updatePhysics();
        this.lastWasFull = scene.physics.broadphaseRebuilds > rebuildsBefore;
    }

    public lastBuildWasFull(): boolean {
        return this.lastWasFull;
    }

    public pairs(out: PairList): number {
        const scene = this.sceneOrNull!, pairs = scene.physics.pairs();
        out.clear();
        for (let k = 0; k < pairs.pairCount; k++) out.pushOrdered(scene.itemOf(pairs.pairA[k]), scene.itemOf(pairs.pairB[k]));
        return out.pairCount;
    }

    public overlapSphere(x: number, y: number, z: number, radius: number, hits: Int32Array): number {
        const scene = this.sceneOrNull!, found = scene.physics.overlapSphere(x, y, z, radius), slots = scene.physics.hits;
        for (let k = 0; k < found; k++) hits[k] = scene.itemOf(slots[k]);
        return found;
    }
}
