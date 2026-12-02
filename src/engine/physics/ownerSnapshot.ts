import type {Entity} from "../core/entity";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../datatypes/aabb";
import {ClusteredBvh} from "./bvh/clusteredBvh";
import type {PairList} from "./bvh/pairList";
import type {ColliderGather} from "./colliderGather";
import {ColliderParts} from "./colliderParts";
import {ownerOverlapsShape, ownersOverlap} from "./ownerOverlaps";
import type {OwnerPartTrees} from "./ownerPartTrees";
import {NO_SLOT, OwnerSlots} from "./ownerSlots";
import type {ShapeRecords} from "./shapeRecords";
import {dropZ} from "./shapes/dropZ";

export type OwnerSlotFilter = (slot: number) => boolean;

export class OwnerSnapshot implements ColliderGather {
    public readonly slots = new OwnerSlots();
    public readonly parts = new ColliderParts();
    public readonly bvh = new ClusteredBvh();
    public partTrees: OwnerPartTrees | undefined;
    public partTreesInUse: OwnerPartTrees | undefined;
    public version = 0;
    public rebuilds = 0;
    public ignoreZ = false;
    private liveSlots = new Int32Array(0);
    private _hits = new Int32Array(0);

    public get hits(): Int32Array {
        return this._hits;
    }

    public beginGather(ignoreZ: boolean): void {
        this.ignoreZ = ignoreZ;
        this.parts.clear();
        this.slots.clearParts();
    }

    public addSphere(owner: Entity, matrices: Float32Array, offset: number, radiusUnits: number): void {
        const part = this.addPart(owner);
        this.parts.setSphereFromMatrix(part, matrices, offset, radiusUnits);
        this.includePart(part);
    }

    public addAabb(owner: Entity, matrices: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number): void {
        const part = this.addPart(owner);
        this.parts.setAabbFromMatrix(part, matrices, offset, halfX, halfY, halfZ);
        this.includePart(part);
    }

    public addBox(owner: Entity, matrices: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number): void {
        const part = this.addPart(owner);
        this.parts.setBoxFromMatrix(part, matrices, offset, halfX, halfY, halfZ);
        this.includePart(part);
    }

    public finishGather(): void {
        this.slots.releaseEmptyAndListChanges();
        this.parts.groupByOwner(this.slots);
    }

    public updateBroadphase(): void {
        const slots = this.slots, bvh = this.bvh;
        const trees = this.partTrees;
        if (trees !== undefined) {
            trees.update();
            this.partTreesInUse = trees.hasTrees ? trees : undefined;
        }
        if (this._hits.length < slots.capacity) this._hits = new Int32Array(slots.capacity);
        for (let k = 0; k < slots.releasedCount; k++) bvh.remove(slots.released[k]);
        if (bvh.insertsCallForRebuild(slots.acquiredCount, slots.liveCount)) this.rebuild();
        else {
            for (let k = 0; k < slots.acquiredCount; k++) bvh.insert(slots.acquired[k], slots.bounds);
            if (!bvh.refitStillTight(slots.bounds)) this.rebuild();
        }
        slots.clearChanges();
        this.version++;
    }

    public ownersOverlapping(query: ShapeRecords, shape: number, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): number {
        const bvh = this.bvh, count = bvh.candidatesInAabb(minX, minY, minZ, maxX, maxY, maxZ);
        const candidates = bvh.candidates, hits = this._hits, trees = this.partTreesInUse;
        let found = 0;
        for (let k = 0; k < count; k++) {
            const slot = candidates[k];
            const touching = trees !== undefined ? trees.ownerOverlapsShape(slot, query, shape) : ownerOverlapsShape(this.parts, this.slots, slot, query, shape);
            if (touching) hits[found++] = slot;
        }
        return found;
    }

    public ownersOverlap(lowerSlot: number, higherSlot: number): boolean {
        const trees = this.partTreesInUse;
        return trees !== undefined ? trees.ownersOverlap(lowerSlot, higherSlot) : ownersOverlap(this.parts, this.slots, lowerSlot, higherSlot);
    }

    public ownersOverlappingOwner(slot: number, candidateFilterOrNull: OwnerSlotFilter | null, hits: Int32Array): number {
        const slots = this.slots, bounds = slots.bounds, o = slot * AABB_STRIDE, bvh = this.bvh;
        const count = bvh.candidatesInAabb(bounds[o + AABB_MIN_X], bounds[o + AABB_MIN_Y], bounds[o + AABB_MIN_Z],
            bounds[o + AABB_MAX_X], bounds[o + AABB_MAX_Y], bounds[o + AABB_MAX_Z]);
        const candidates = bvh.candidates;
        let found = 0;
        for (let k = 0; k < count; k++) {
            const other = candidates[k];
            if (other === slot || (candidateFilterOrNull !== null && !candidateFilterOrNull(other))) continue;
            const touching = other < slot ? this.ownersOverlap(other, slot) : this.ownersOverlap(slot, other);
            if (touching) hits[found++] = other;
        }
        return found;
    }

    public overlappingPairsInto(list: PairList): void {
        this.bvh.candidatePairsInto(list);
        const pairA = list.pairA, pairB = list.pairB;
        let kept = 0;
        for (let k = 0; k < list.pairCount; k++) {
            const a = pairA[k], b = pairB[k];
            if (!this.ownersOverlap(a, b)) continue;
            pairA[kept] = a;
            pairB[kept] = b;
            kept++;
        }
        list.truncate(kept);
    }

    private rebuild(): void {
        const slots = this.slots;
        if (this.liveSlots.length < slots.capacity) this.liveSlots = new Int32Array(slots.capacity);
        this.bvh.rebuild(slots.bounds, this.liveSlots, slots.liveSlotsInto(this.liveSlots));
        this.rebuilds++;
    }

    public addPart(owner: Entity): number {
        let slot = this.slots.slotOf(owner);
        if (slot === NO_SLOT) slot = this.slots.acquire(owner);
        return this.parts.add(slot);
    }

    public includePart(part: number): void {
        if (this.ignoreZ) dropZ(this.parts, part);
        this.slots.include(this.parts.ownerSlot[part], this.parts.bounds, part);
    }
}
