import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import type {System} from "../core/system";
import type {World} from "../core/world";
import {AABB_STRIDE} from "../datatypes/aabb";
import {Vec} from "../math/types/vec";
import type {ReadonlyVec3, Vec3} from "../math/types/vec";
import type {TokenOrCtor} from "../util/tokenUtils";
import {closestItemAlongSegment, itemsAlongSegment, NO_ITEM, TraversalStack} from "./bvh/segmentTraversal";
import type {ColliderParts} from "./colliderParts";
import type {OwnerPartTrees} from "./ownerPartTrees";
import type {OwnerSnapshot} from "./ownerSnapshot";
import {NO_SLOT} from "./ownerSlots";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {NO_TICK, PhysicsWorld} from "./physicsWorld";
import {QueryFilter} from "./queryFilter";
import {shapeExtensionOf} from "./shapeExtensions";
import {shapesOverlap} from "./shapeOverlap";
import {FIRST_EXTENSION_SHAPE, SHAPE_AABB, SHAPE_SPHERE, ShapeRecords} from "./shapeRecords";
import {BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "./shapes/box";
import {NO_HIT, sphereCastAabbDistance, sphereCastBoxDistance, sphereDistance} from "./shapes/rayCasts";
import {
    CONTACT_FLOATS,
    CONTACT_NORMAL_X,
    CONTACT_NORMAL_Y,
    CONTACT_NORMAL_Z,
    CONTACT_POINT_X,
    CONTACT_POINT_Y,
    CONTACT_POINT_Z,
    writeSphereCastAabbContact,
    writeSphereCastBoxContact,
    writeSphereContact,
} from "./shapes/rayContacts";

const RAYCAST = 0, SPHERE_CAST = 1, RAYCAST_ALL = 2, SPHERE_CAST_ALL = 3;
const NO_CALL = -1;
const FIRST_ALL_CALL = RAYCAST_ALL;
const CALL_NAMES: readonly string[] = ["raycast", "sphereCast", "raycastAll", "sphereCastAll"];
const RAY_RADIUS_UNITS = 0;
const START_INSIDE_DISTANCE = 0;
const QUERY = 0, QUERY_CAPACITY = 1;
const NO_PART = -1;
const ENTITY_AT = "entityAt", DISTANCE_AT = "distanceAt";
const MISSING_PHYSICS_SYSTEMS = "PhysicsCasts needs PHYSICS_SYSTEMS: use a collider so the generator adds them, or call createSystems(world, PHYSICS_SYSTEMS)";

export interface CastFilter {
    readonly targets?: readonly TokenOrCtor[];
    readonly targetsWithout?: readonly TokenOrCtor[];
}

export interface CastHit {
    readonly entity: Entity;
    readonly distanceUnits: number;
    readonly point: ReadonlyVec3;
    readonly normal: ReadonlyVec3;
}

class CastHitRecord implements CastHit {
    public entity: Entity = NULL_ENTITY;
    public distanceUnits = 0;
    public readonly point: Vec3 = Vec.alloc3();
    public readonly normal: Vec3 = Vec.alloc3();
}

export class PhysicsCasts {
    private readonly filter: QueryFilter;
    private readonly start = new ShapeRecords(QUERY_CAPACITY);
    private readonly stack = new TraversalStack();
    private readonly partStack = new TraversalStack();
    private readonly contact = new Float64Array(CONTACT_FLOATS);
    private readonly closest = new CastHitRecord();
    private hitSlots = new Int32Array(0);
    private hitDistances = new Float64Array(0);
    private hitEntities = new Uint32Array(0);
    private snapshot: OwnerSnapshot | undefined;
    private ox = 0;
    private oy = 0;
    private oz = 0;
    private dx = 0;
    private dy = 0;
    private dz = 0;
    private radius = 0;
    private ignoredSlot = NO_SLOT;
    private nearestPart = NO_PART;
    private treeFirstPart = NO_PART;
    private physicsSystemsFound = false;
    private lastCall = NO_CALL;
    private castTick = NO_TICK;
    private hitTick = NO_TICK;
    private allTick = NO_TICK;
    private allCount = 0;

    public constructor(private readonly system: System, filterOrNothing?: CastFilter) {
        this.filter = new QueryFilter(filterOrNothing?.targets, filterOrNothing?.targetsWithout);
    }

    public get hit(): CastHit {
        if (this.hitTick !== this.system.world.time.tickCount) throw new Error(this.staleHitMessage());
        return this.closest;
    }

    public entityAt(k: number): Entity {
        this.requireAllHit(ENTITY_AT, k);
        return this.hitEntities[k] as Entity;
    }

    public distanceAt(k: number): number {
        this.requireAllHit(DISTANCE_AT, k);
        return this.hitDistances[k];
    }

    public raycast(origin: ReadonlyVec3, direction: ReadonlyVec3, maxDistanceUnits: number, ignoreOrUndefined?: Entity): boolean {
        return this.castClosest(RAYCAST, origin, RAY_RADIUS_UNITS, direction, maxDistanceUnits, ignoreOrUndefined);
    }

    public sphereCast(origin: ReadonlyVec3, radiusUnits: number, direction: ReadonlyVec3, maxDistanceUnits: number, ignoreOrUndefined?: Entity): boolean {
        return this.castClosest(SPHERE_CAST, origin, radiusUnits, direction, maxDistanceUnits, ignoreOrUndefined);
    }

    public raycastAll(origin: ReadonlyVec3, direction: ReadonlyVec3, maxDistanceUnits: number, ignoreOrUndefined?: Entity): number {
        return this.castAll(RAYCAST_ALL, origin, RAY_RADIUS_UNITS, direction, maxDistanceUnits, ignoreOrUndefined);
    }

    public sphereCastAll(origin: ReadonlyVec3, radiusUnits: number, direction: ReadonlyVec3, maxDistanceUnits: number, ignoreOrUndefined?: Entity): number {
        return this.castAll(SPHERE_CAST_ALL, origin, radiusUnits, direction, maxDistanceUnits, ignoreOrUndefined);
    }

    private castClosest(call: number, origin: ReadonlyVec3, radius: number, direction: ReadonlyVec3, maxDistanceUnits: number, ignoreOrUndefined: Entity | undefined): boolean {
        const snapshot = this.beginCast(call, origin, radius, direction, maxDistanceUnits, ignoreOrUndefined);
        if (snapshot === undefined) return false;
        const bvh = snapshot.bvh;
        const slot = closestItemAlongSegment(bvh.nodes, bvh.rootNode, this.ox, this.oy, this.oz, this.dx, this.dy, this.dz,
            radius, maxDistanceUnits, this.distanceToOwner, this.stack);
        if (slot === NO_ITEM) return false;
        this.writeClosestHit(snapshot, slot, this.distanceToOwner(slot, maxDistanceUnits));
        this.hitTick = this.castTick;
        return true;
    }

    private castAll(call: number, origin: ReadonlyVec3, radius: number, direction: ReadonlyVec3, maxDistanceUnits: number, ignoreOrUndefined: Entity | undefined): number {
        const snapshot = this.beginCast(call, origin, radius, direction, maxDistanceUnits, ignoreOrUndefined);
        this.allTick = this.castTick;
        this.allCount = 0;
        if (snapshot === undefined) return 0;
        this.ensureHitCapacity(snapshot.slots.capacity);
        const bvh = snapshot.bvh, slots = this.hitSlots, entities = this.hitEntities, entityOf = snapshot.slots.entityOf;
        const count = itemsAlongSegment(bvh.nodes, bvh.rootNode, this.ox, this.oy, this.oz, this.dx, this.dy, this.dz,
            radius, maxDistanceUnits, this.distanceToOwner, this.stack, slots, this.hitDistances);
        for (let k = 0; k < count; k++) entities[k] = entityOf[slots[k]];
        this.allCount = count;
        return count;
    }

    private beginCast(call: number, origin: ReadonlyVec3, radius: number, direction: ReadonlyVec3, maxDistanceUnits: number, ignoreOrUndefined: Entity | undefined): OwnerSnapshot | undefined {
        const world = this.system.world, name = CALL_NAMES[call];
        this.lastCall = call;
        this.castTick = world.time.tickCount;
        this.hitTick = NO_TICK;
        this.allTick = NO_TICK;
        this.snapshot = undefined;
        if (!(radius >= 0)) throw new Error(`PhysicsCasts.${name} needs radiusUnits >= 0, got ${radius}`);
        if (!(maxDistanceUnits >= 0)) throw new Error(`PhysicsCasts.${name} needs maxDistanceUnits >= 0 (Infinity is allowed), got ${maxDistanceUnits}`);
        const ox = Vec.x(origin), oy = Vec.y(origin), oz = Vec.z(origin);
        if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(oz)) throw new Error(`PhysicsCasts.${name} needs a finite origin, got (${ox}, ${oy}, ${oz})`);
        this.requirePhysicsSystems(world);
        const physics = world.resources.tryGet(PhysicsWorld), snapshot = physics !== undefined && physics.isCurrent() ? physics.latestSnapshot : undefined;
        const ignoreZ = snapshot !== undefined ? snapshot.ignoreZ : world.resources.tryGet(PhysicsSettings)?.ignoreZ === true;
        const dx = Vec.x(direction), dy = Vec.y(direction), dz = ignoreZ ? 0 : Vec.z(direction), length = Math.hypot(dx, dy, dz);
        if (!(length > 0 && length < Infinity)) {
            const plane = ignoreZ ? " in x and y (PhysicsSettings.ignoreZ drops z)" : "";
            throw new Error(`PhysicsCasts.${name} needs a direction of finite, non-zero length${plane}, got (${Vec.x(direction)}, ${Vec.y(direction)}, ${Vec.z(direction)})`);
        }
        this.ox = ox;
        this.oy = oy;
        this.oz = ignoreZ ? 0 : oz;
        this.dx = dx / length;
        this.dy = dy / length;
        this.dz = dz / length;
        this.radius = radius;
        if (physics === undefined || snapshot === undefined) return undefined;
        this.snapshot = snapshot;
        this.start.setSphere(QUERY, this.ox, this.oy, this.oz, radius);
        this.ignoredSlot = ignoreOrUndefined === undefined ? NO_SLOT : physics.ownerSlotOf(ignoreOrUndefined);
        return snapshot;
    }

    private requirePhysicsSystems(world: World): void {
        if (this.physicsSystemsFound) return;
        if (world.tryGetSystem(PhysicsSystemGroup) === undefined) throw new Error(MISSING_PHYSICS_SYSTEMS);
        this.physicsSystemsFound = true;
    }

    private readonly distanceToOwner = (slot: number, limit: number): number => {
        if (slot === this.ignoredSlot) return NO_HIT;
        const snapshot = this.snapshot!, slots = snapshot.slots;
        if (!this.filter.passes(this.system.world, slots.entityOf[slot] as Entity)) return NO_HIT;
        const trees = snapshot.partTreesInUse;
        if (trees !== undefined && trees.isTreeOwner(slot)) return this.distanceToTreeOwner(trees, slot, limit);
        const parts = snapshot.parts, byOwner = parts.byOwner, first = slots.firstPart[slot], end = first + slots.partCount[slot];
        let nearest = NO_HIT;
        for (let k = first; k < end; k++) {
            const part = byOwner[k], distance = this.distanceToPart(parts, part, nearest === NO_HIT ? limit : nearest);
            if (distance === NO_HIT || (nearest !== NO_HIT && distance >= nearest)) continue;
            nearest = distance;
            this.nearestPart = part;
        }
        return nearest;
    };

    private distanceToTreeOwner(trees: OwnerPartTrees, slot: number, limit: number): number {
        const tree = trees.treeOf(slot), snapshot = this.snapshot!, parts = snapshot.parts;
        this.treeFirstPart = snapshot.slots.firstPart[slot];
        const ordinal = closestItemAlongSegment(tree.nodes, tree.root, this.ox, this.oy, this.oz, this.dx, this.dy, this.dz,
            this.radius, limit, this.distanceToOrdinal, this.partStack);
        if (ordinal === NO_ITEM) return NO_HIT;
        const part = parts.byOwner[this.treeFirstPart + ordinal];
        this.nearestPart = part;
        return this.distanceToPart(parts, part, limit);
    }

    private readonly distanceToOrdinal = (ordinal: number, limit: number): number => {
        const parts = this.snapshot!.parts;
        return this.distanceToPart(parts, parts.byOwner[this.treeFirstPart + ordinal], limit);
    };

    private distanceToPart(parts: ColliderParts, part: number, limit: number): number {
        if (shapesOverlap(parts, part, this.start, QUERY)) return START_INSIDE_DISTANCE;
        const kind = parts.kind[part], radius = this.radius;
        const ox = this.ox, oy = this.oy, oz = this.oz, dx = this.dx, dy = this.dy, dz = this.dz;
        if (kind === SHAPE_SPHERE) {
            const boxes = parts.boxes, o = part * BOX_STRIDE;
            return sphereDistance(ox, oy, oz, dx, dy, dz, limit, boxes[o + BOX_CENTRE_X], boxes[o + BOX_CENTRE_Y], boxes[o + BOX_CENTRE_Z], parts.radius[part] + radius);
        }
        if (kind === SHAPE_AABB) return sphereCastAabbDistance(ox, oy, oz, dx, dy, dz, radius, limit, parts.bounds, part * AABB_STRIDE);
        if (kind >= FIRST_EXTENSION_SHAPE) return shapeExtensionOf(kind).castDistance(parts, part, ox, oy, oz, dx, dy, dz, radius, limit);
        return sphereCastBoxDistance(ox, oy, oz, dx, dy, dz, radius, limit, parts.boxes, part * BOX_STRIDE);
    }

    private writeClosestHit(snapshot: OwnerSnapshot, slot: number, distance: number): void {
        const hit = this.closest, contact = this.contact;
        hit.entity = snapshot.slots.entityOf[slot] as Entity;
        hit.distanceUnits = distance;
        if (distance === START_INSIDE_DISTANCE) {
            Vec.set3(hit.point, this.ox, this.oy, this.oz);
            Vec.set3(hit.normal, -this.dx, -this.dy, -this.dz);
            return;
        }
        this.writePartContact(snapshot.parts, this.nearestPart, distance);
        Vec.set3(hit.point, contact[CONTACT_POINT_X], contact[CONTACT_POINT_Y], contact[CONTACT_POINT_Z]);
        Vec.set3(hit.normal, contact[CONTACT_NORMAL_X], contact[CONTACT_NORMAL_Y], contact[CONTACT_NORMAL_Z]);
    }

    private writePartContact(parts: ColliderParts, part: number, distance: number): void {
        const kind = parts.kind[part], radius = this.radius, out = this.contact;
        const ox = this.ox, oy = this.oy, oz = this.oz, dx = this.dx, dy = this.dy, dz = this.dz;
        if (kind === SHAPE_SPHERE) {
            const boxes = parts.boxes, o = part * BOX_STRIDE;
            writeSphereContact(ox, oy, oz, dx, dy, dz, distance, boxes[o + BOX_CENTRE_X], boxes[o + BOX_CENTRE_Y], boxes[o + BOX_CENTRE_Z], parts.radius[part], out);
        } else if (kind === SHAPE_AABB) {
            writeSphereCastAabbContact(ox, oy, oz, dx, dy, dz, radius, distance, parts.bounds, part * AABB_STRIDE, out);
        } else if (kind >= FIRST_EXTENSION_SHAPE) {
            shapeExtensionOf(kind).writeCastContact(parts, part, ox, oy, oz, dx, dy, dz, radius, distance, out);
        } else {
            writeSphereCastBoxContact(ox, oy, oz, dx, dy, dz, radius, distance, parts.boxes, part * BOX_STRIDE, out);
        }
    }

    private ensureHitCapacity(slotCapacity: number): void {
        if (this.hitSlots.length >= slotCapacity) return;
        this.hitSlots = new Int32Array(slotCapacity);
        this.hitDistances = new Float64Array(slotCapacity);
        this.hitEntities = new Uint32Array(slotCapacity);
    }

    private requireAllHit(read: string, k: number): void {
        if (this.allTick !== this.system.world.time.tickCount || (k >>> 0) !== k || k >= this.allCount) throw new Error(this.staleAllHitMessage(read, k));
    }

    private staleHitMessage(): string {
        if (this.lastCall === NO_CALL) return "PhysicsCasts.hit read before any cast";
        const name = CALL_NAMES[this.lastCall], tick = this.system.world.time.tickCount;
        if (this.lastCall >= FIRST_ALL_CALL) return `PhysicsCasts.hit read after ${name}, which reports through entityAt and distanceAt`;
        if (this.castTick !== tick) return `PhysicsCasts.hit read in tick ${tick}, but its ${name} ran in tick ${this.castTick}`;
        return `PhysicsCasts.hit read after ${name} found nothing`;
    }

    private staleAllHitMessage(read: string, k: number): string {
        if (this.lastCall === NO_CALL) return `PhysicsCasts.${read} read before any cast`;
        const name = CALL_NAMES[this.lastCall], tick = this.system.world.time.tickCount;
        if (this.lastCall < FIRST_ALL_CALL) return `PhysicsCasts.${read} read after ${name}, which reports through hit`;
        if (this.castTick !== tick) return `PhysicsCasts.${read} read in tick ${tick}, but its ${name} ran in tick ${this.castTick}`;
        return `PhysicsCasts.${read}(${k}) is outside [0, ${this.allCount}) of the last ${name}`;
    }
}
