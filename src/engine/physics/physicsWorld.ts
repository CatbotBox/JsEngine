import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import type {Time} from "../core/time";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z} from "../datatypes/aabb";
import type {ReadonlyVec3, ReadonlyVec4} from "../math/types/vec";
import {PairList} from "./bvh/pairList";
import type {ReadonlyPairList} from "./bvh/pairList";
import type {ColliderGather} from "./colliderGather";
import type {ColliderOwners} from "./colliderOwners";
import {OwnerSnapshot} from "./ownerSnapshot";
import type {OwnerSlotFilter} from "./ownerSnapshot";
import {NO_SLOT} from "./ownerSlots";
import {ShapeRecords} from "./shapeRecords";
import {dropZ} from "./shapes/dropZ";

export const NO_TICK = -1;

const NO_VERSION = -1;
const QUERY = 0, QUERY_CAPACITY = 1;
const NO_CANDIDATE_FILTER = null;

export class PhysicsWorld extends Resource {
    private readonly snapshot = new OwnerSnapshot();
    private readonly ownerPairs = new PairList();
    private readonly query = new ShapeRecords(QUERY_CAPACITY);
    private time: Time | undefined;
    private owners: ColliderOwners | undefined;
    private updatedTick = NO_TICK;
    private pairsVersion = NO_VERSION;
    private ignoreZ = false;

    public get hits(): Int32Array {
        return this.snapshot.hits;
    }

    public get broadphaseRebuilds(): number {
        return this.snapshot.rebuilds;
    }

    public get latestSnapshotTick(): number {
        return this.updatedTick;
    }

    public get latestSnapshotVersion(): number {
        return this.snapshot.version;
    }

    public get latestSnapshot(): OwnerSnapshot {
        return this.snapshot;
    }

    public entityOf(slot: number): Entity {
        return this.snapshot.slots.entityOf[slot] as Entity;
    }

    public ownerSlotOf(entity: Entity): number {
        return this.owners === undefined ? NO_SLOT : this.snapshot.slots.slotOf(this.owners.ownerOf(entity));
    }

    public beginGather(time: Time, ignoreZ: boolean, owners: ColliderOwners): ColliderGather {
        this.time = time;
        this.ignoreZ = ignoreZ;
        this.owners = owners;
        this.updatedTick = NO_TICK;
        this.snapshot.beginGather(ignoreZ);
        return this.snapshot;
    }

    public finishGather(): void {
        this.snapshot.finishGather();
    }

    public updateBroadphase(): void {
        this.snapshot.updateBroadphase();
        if (this.time !== undefined) this.updatedTick = this.time.tickCount;
    }

    public isCurrent(): boolean {
        return this.time !== undefined && this.updatedTick === this.time.tickCount;
    }

    public overlapSphere(x: number, y: number, z: number, radius: number): number {
        if (!this.isCurrent()) return 0;
        this.query.setSphere(QUERY, x, y, z, radius);
        return this.ownersOverlappingQuery();
    }

    public overlapAABB(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): number {
        if (!this.isCurrent()) return 0;
        this.query.setAabb(QUERY, minX, minY, minZ, maxX, maxY, maxZ);
        return this.ownersOverlappingQuery();
    }

    public overlapBox(centre: ReadonlyVec3, halfExtents: ReadonlyVec3, rotation: ReadonlyVec4): number {
        if (!this.isCurrent()) return 0;
        this.query.setRotatedBox(QUERY, centre, halfExtents, rotation);
        return this.ownersOverlappingQuery();
    }

    public overlapEntity(entity: Entity): number {
        if (!this.isCurrent()) return 0;
        return this.overlapEntityInLatestSnapshot(entity, NO_CANDIDATE_FILTER, this.snapshot.hits);
    }

    public overlapEntityInLatestSnapshot(entity: Entity, candidateFilterOrNull: OwnerSlotFilter | null, hitsOut: Int32Array): number {
        if (this.updatedTick === NO_TICK) return 0;
        const slot = this.ownerSlotOf(entity);
        return slot === NO_SLOT ? 0 : this.snapshot.ownersOverlappingOwner(slot, candidateFilterOrNull, hitsOut);
    }

    public pairs(): ReadonlyPairList {
        const list = this.ownerPairs;
        if (!this.isCurrent()) {
            list.clear();
            this.pairsVersion = NO_VERSION;
        } else if (this.pairsVersion !== this.snapshot.version) {
            this.pairsVersion = this.snapshot.version;
            this.snapshot.overlappingPairsInto(list);
        }
        return list;
    }

    private ownersOverlappingQuery(): number {
        if (this.ignoreZ) dropZ(this.query, QUERY);
        const bounds = this.query.bounds;
        return this.snapshot.ownersOverlapping(this.query, QUERY, bounds[AABB_MIN_X], bounds[AABB_MIN_Y], bounds[AABB_MIN_Z],
            bounds[AABB_MAX_X], bounds[AABB_MAX_Y], bounds[AABB_MAX_Z]);
    }
}
