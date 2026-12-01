import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import {World} from "../core/world";
import {AABB_STRIDE} from "../datatypes/aabb";
import {Mulberry32Random} from "../math/randomSource";
import {Vec} from "../math/types/vec";
import type {ReadonlyVec3, Vec3} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalScale} from "../translation/localScale";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {AABBCollider} from "./aabbCollider";
import {AfterPhysicsSystemGroup} from "./afterPhysicsSystemGroup";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import type {OwnerSnapshot} from "./ownerSnapshot";
import {NO_SLOT} from "./ownerSlots";
import {PhysicsBody} from "./physicsBody";
import {PhysicsCasts} from "./physicsCasts";
import {PHYSICS_SYSTEM_GROUP_PRIORITY} from "./physicsPriorities";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {shapesOverlap} from "./shapeOverlap";
import {SHAPE_AABB, SHAPE_SPHERE, ShapeRecords} from "./shapeRecords";
import {aabbOverlapsAabb, writeAabb} from "./shapes/aabb";
import {BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "./shapes/box";
import {NO_HIT, sphereCastAabbDistance, sphereCastBoxDistance, sphereDistance} from "./shapes/rayCasts";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const AFTER_PHYSICS_PRIORITY = PHYSICS_SYSTEM_GROUP_PRIORITY + 1;
const BEFORE_PHYSICS_PRIORITY = PHYSICS_SYSTEM_GROUP_PRIORITY - 1;
const IGNORE_Z = true, KEEP_Z = false;
const DISABLED = false;
const RAY = 0;
const JUST_SHORT_UNITS = 1e-9;
const FLOAT32_DIGITS = 5, FLOAT32_ROUNDING = 1e5;
const START = 0, ONE_SHAPE = 1;
const SCENE_SEED = 4040, SINGLES = 860, BODIES = 70, MIN_PARTS = 2, EXTRA_PARTS = 2, FIELD_UNITS = 120, DEPTH_UNITS = 6;
const MIN_EXTENT_UNITS = 0.3, MAX_EXTENT_UNITS = 2.2, MIN_SCALE = 0.5, MAX_SCALE = 2, PART_SPREAD_UNITS = 3;
const SPHERE_SHARE = 0.4, AABB_SHARE = 0.7, TRIGGER_SHARE = 0.1, SCALED_SHARE = 0.5;
const CASTS = 160, CAST_SEED = 99, AXIS_SHARE = 0.25, RAY_SHARE = 0.4, MAX_CAST_RADIUS_UNITS = 2.5, INFINITE_SHARE = 0.3, IGNORE_SHARE = 0.3;
const MIN_FOUND_SHARE = 0.5;
const ORACLE_SEED = 515, ORACLE_SINGLES = 36, ORACLE_BODIES = 6, ORACLE_FIELD_UNITS = 14, ORACLE_CASTS = 160, ORACLE_LIMIT_UNITS = 24;
const ORACLE_SAMPLES = 2400, BISECTION_STEPS = 80, ORACLE_TOLERANCE_UNITS = 1e-9, GRAZE_SLACK_UNITS = 1e-9, MAX_GRAZE_SHARE = 0.05;
const MATCH_SAMPLES = 3;
const EQUAL_RAYS = 200;
const FLOOR_HALF_X = 2, FLOOR_HALF_Y = 0.1, FLOOR_HALF_Z = 2, FLOOR_STRETCH_Z = 3, FLOOR_TURN_RADIANS = Math.PI / 6;
const FLOOR_TOP_Y = FLOOR_HALF_Y / Math.cos(FLOOR_TURN_RADIANS);
const PROBE_GAP_UNITS = 0.02, PROBE_RADIUS_UNITS = 0.01, RAY_HEIGHT_UNITS = 5;

class Enemy extends Component {
}

class Spent extends Component {
}

class Caster extends System {
    public readonly casts = new PhysicsCasts(this);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
    }
}

class EnemyCaster extends System {
    public readonly casts = new PhysicsCasts(this, {targets: [Enemy], targetsWithout: [Spent]});

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
    }
}

class SolidCaster extends System {
    public readonly casts = new PhysicsCasts(this, {targetsWithout: [Trigger]});

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
    }
}

class EarlyCaster extends System {
    public readonly casts = new PhysicsCasts(this);
    public found = true;
    public count = -1;

    override priority(): number {
        return BEFORE_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
        this.found = this.casts.raycast(ORIGIN, PLUS_X, Infinity);
        this.count = this.casts.raycastAll(ORIGIN, PLUS_X, Infinity);
    }
}

interface RandomCast {
    readonly origin: Vec3;
    readonly direction: Vec3;
    readonly radius: number;
    readonly max: number;
    readonly ignore: Entity | undefined;
}

type Hit = [Entity, number];

const ORIGIN = Vec.alloc3(0, 0, 0), PLUS_X = Vec.alloc3(1, 0, 0), MINUS_X = Vec.alloc3(-1, 0, 0), PLUS_Y = Vec.alloc3(0, 1, 0), MINUS_Y = Vec.alloc3(0, -1, 0);

function vec(x: number, y: number, z: number): Vec3 {
    return Vec.alloc3(x, y, z);
}

function newWorldWithPhysics(ignoreZ: boolean = KEEP_Z): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    world.resources.getOrCreate(PhysicsSettings).ignoreZ = ignoreZ;
    return world;
}

function casterIn(world: World): PhysicsCasts {
    return world.getOrCreateSystem(Caster).casts;
}

function sphereAt(world: World, name: string, x: number, y: number, z: number, radius: number, ...tags: Component[]): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(x, y, z), new SphereCollider(radius), ...tags]);
}

function aabbAt(world: World, name: string, x: number, y: number, z: number, half: number, ...tags: Component[]): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(x, y, z), new AABBCollider(half, half, half), ...tags]);
}

function boxAt(world: World, name: string, x: number, y: number, z: number, half: number, ...tags: Component[]): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(x, y, z), new BoxCollider(half, half, half), ...tags]);
}

function bodyAt(world: World, name: string, x: number, ...tags: Component[]): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(x, 0, 0), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static), ...tags]);
}

function partOf(world: World, body: Entity, name: string, x: number, collider: Component, ...tags: Component[]): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(x, 0, 0), collider, new Parent(body), ...tags]);
}

function rounded(value: number): number {
    return Math.round(value * FLOAT32_ROUNDING) / FLOAT32_ROUNDING + 0;
}

function expectVec(v: ReadonlyVec3, x: number, y: number, z: number): void {
    expect([Vec.x(v), Vec.y(v), Vec.z(v)].map(rounded)).toEqual([x, y, z].map(rounded));
}

function closeVec(v: ReadonlyVec3, x: number, y: number, z: number): boolean {
    const tolerance = Math.pow(10, -FLOAT32_DIGITS);
    return Math.abs(Vec.x(v) - x) < tolerance && Math.abs(Vec.y(v) - y) < tolerance && Math.abs(Vec.z(v) - z) < tolerance;
}

function allHits(casts: PhysicsCasts, count: number): Hit[] {
    return Array.from({length: count}, (_, k): Hit => [casts.entityAt(k), casts.distanceAt(k)]);
}

function randomUnitQuaternion(random: Mulberry32Random): number[] {
    const q = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() - 0.5], length = Math.hypot(q[0], q[1], q[2], q[3]);
    return q.map(value => value / length);
}

function randomCollider(random: Mulberry32Random): Component[] {
    const extent = () => MIN_EXTENT_UNITS + random.next() * (MAX_EXTENT_UNITS - MIN_EXTENT_UNITS), scale = () => MIN_SCALE + random.next() * (MAX_SCALE - MIN_SCALE);
    const kind = random.next(), scaled = random.next() < SCALED_SHARE, components: Component[] = [];
    if (kind < SPHERE_SHARE) components.push(new SphereCollider(extent()));
    else if (kind < AABB_SHARE) components.push(new AABBCollider(extent(), extent(), extent()));
    else {
        const [qx, qy, qz, qw] = randomUnitQuaternion(random);
        components.push(new BoxCollider(extent(), extent(), extent()), new LocalRotation(qx, qy, qz, qw));
    }
    if (scaled) components.push(new LocalScale(scale(), scale(), scale()));
    if (random.next() < TRIGGER_SHARE) components.push(new Trigger());
    return components;
}

function buildScene(world: World, random: Mulberry32Random, singles: number, bodies: number, field: number): Entity[] {
    const em = world.entityManager, entities: Entity[] = [], place = () => (random.next() - 0.5) * field, depth = () => (random.next() - 0.5) * DEPTH_UNITS;
    for (let k = 0; k < singles; k++) entities.push(em.createEntity("single", [new LocalPosition(place(), place(), depth()), ...randomCollider(random)]));
    for (let k = 0; k < bodies; k++) {
        const [qx, qy, qz, qw] = randomUnitQuaternion(random);
        const body = em.createEntity("body", [new LocalPosition(place(), place(), depth()), new LocalRotation(qx, qy, qz, qw), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        entities.push(body);
        const parts = MIN_PARTS + Math.floor(random.next() * (EXTRA_PARTS + 1));
        for (let p = 0; p < parts; p++) {
            const offset = () => (random.next() - 0.5) * PART_SPREAD_UNITS;
            entities.push(em.createEntity("part", [new LocalPosition(offset(), offset(), offset()), new Parent(body), ...randomCollider(random)]));
        }
    }
    return entities;
}

function randomCastIn(random: Mulberry32Random, field: number, ignoreZ: boolean, entities: readonly Entity[]): RandomCast {
    const place = () => (random.next() - 0.5) * field;
    let x = random.next() - 0.5, y = random.next() - 0.5, z = random.next() - 0.5;
    if (random.next() < AXIS_SHARE) {
        const axis = Math.floor(random.next() * (ignoreZ ? 2 : 3)), sign = random.next() < 0.5 ? -1 : 1;
        [x, y, z] = [axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0];
    }
    const radius = random.next() < RAY_SHARE ? RAY : random.next() * MAX_CAST_RADIUS_UNITS;
    const max = random.next() < INFINITE_SHARE ? Infinity : random.next() * field;
    const ignore = random.next() < IGNORE_SHARE ? entities[Math.floor(random.next() * entities.length)] : undefined;
    return {origin: vec(place(), place(), (random.next() - 0.5) * DEPTH_UNITS * 2), direction: vec(x, y, z), radius, max, ignore};
}

function flattened(snapshot: OwnerSnapshot, cast: RandomCast): number[] {
    const z = snapshot.ignoreZ ? 0 : Vec.z(cast.direction), length = Math.hypot(Vec.x(cast.direction), Vec.y(cast.direction), z);
    return [Vec.x(cast.origin), Vec.y(cast.origin), snapshot.ignoreZ ? 0 : Vec.z(cast.origin), Vec.x(cast.direction) / length, Vec.y(cast.direction) / length, z / length];
}

function partDistance(snapshot: OwnerSnapshot, part: number, segment: readonly number[], radius: number, limit: number): number {
    const [ox, oy, oz, dx, dy, dz] = segment, parts = snapshot.parts, kind = parts.kind[part];
    if (kind === SHAPE_SPHERE) {
        const o = part * BOX_STRIDE, b = parts.boxes;
        return sphereDistance(ox, oy, oz, dx, dy, dz, limit, b[o + BOX_CENTRE_X], b[o + BOX_CENTRE_Y], b[o + BOX_CENTRE_Z], parts.radius[part] + radius);
    }
    if (kind === SHAPE_AABB) return sphereCastAabbDistance(ox, oy, oz, dx, dy, dz, radius, limit, parts.bounds, part * AABB_STRIDE);
    return sphereCastBoxDistance(ox, oy, oz, dx, dy, dz, radius, limit, parts.boxes, part * BOX_STRIDE);
}

function bruteForceHits(physics: PhysicsWorld, cast: RandomCast, passes: (owner: Entity) => boolean): Hit[] {
    const snapshot = physics.latestSnapshot, slots = snapshot.slots, parts = snapshot.parts, segment = flattened(snapshot, cast);
    const start = new ShapeRecords(ONE_SHAPE), ignored = cast.ignore === undefined ? NO_SLOT : physics.ownerSlotOf(cast.ignore), found: [number, number][] = [];
    start.setSphere(START, segment[0], segment[1], segment[2], cast.radius);
    for (let slot = 0; slot < slots.slotEnd; slot++) {
        if (!slots.isLive(slot) || slot === ignored || !passes(slots.entityOf[slot] as Entity)) continue;
        let nearest = NO_HIT;
        for (let k = slots.firstPart[slot]; k < slots.firstPart[slot] + slots.partCount[slot]; k++) {
            const part = parts.byOwner[k];
            const distance = shapesOverlap(parts, part, start, START) ? 0 : partDistance(snapshot, part, segment, cast.radius, cast.max);
            if (distance !== NO_HIT && (nearest === NO_HIT || distance < nearest)) nearest = distance;
        }
        if (nearest !== NO_HIT) found.push([slot, nearest]);
    }
    return found.sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([slot, distance]): Hit => [slots.entityOf[slot] as Entity, distance]);
}

function castMismatches(casts: PhysicsCasts, physics: PhysicsWorld, cast: RandomCast, passes: (owner: Entity) => boolean, label: string): string[] {
    const expected = bruteForceHits(physics, cast, passes), {origin, direction, radius, max, ignore} = cast, mismatches: string[] = [];
    const found = radius === RAY ? casts.raycast(origin, direction, max, ignore) : casts.sphereCast(origin, radius, direction, max, ignore);
    const closest = found ? [casts.hit.entity, casts.hit.distanceUnits] : [];
    if (JSON.stringify(closest) !== JSON.stringify(expected.slice(0, 1).flat())) mismatches.push(`${label} closest ${JSON.stringify(closest)} vs ${JSON.stringify(expected[0])}`);
    const count = radius === RAY ? casts.raycastAll(origin, direction, max, ignore) : casts.sphereCastAll(origin, radius, direction, max, ignore);
    const all = allHits(casts, count);
    if (JSON.stringify(all) !== JSON.stringify(expected)) mismatches.push(`${label} all ${all.length} vs ${expected.length}`);
    return mismatches;
}

function referenceDistance(snapshot: OwnerSnapshot, cast: RandomCast): number {
    const parts = snapshot.parts, [ox, oy, oz, dx, dy, dz] = flattened(snapshot, cast), probe = new ShapeRecords(ONE_SHAPE), reach = new Float64Array(AABB_STRIDE);
    const limit = cast.max, radius = cast.radius;
    writeAabb(reach, START, Math.min(ox, ox + dx * limit) - radius, Math.min(oy, oy + dy * limit) - radius, Math.min(oz, oz + dz * limit) - radius,
        Math.max(ox, ox + dx * limit) + radius, Math.max(oy, oy + dy * limit) + radius, Math.max(oz, oz + dz * limit) + radius);
    const overlapsAt = (part: number, distance: number, probeRadius: number = radius): boolean => {
        probe.setSphere(START, ox + dx * distance, oy + dy * distance, oz + dz * distance, probeRadius);
        return shapesOverlap(parts, part, probe, START);
    };
    let nearest = NO_HIT;
    for (let part = 0; part < parts.count; part++) {
        if (!aabbOverlapsAabb(parts.bounds, part * AABB_STRIDE, reach, START)) continue;
        let distance = NO_HIT;
        if (overlapsAt(part, 0)) distance = 0;
        else {
            let outside = 0;
            for (let sample = 1; sample <= ORACLE_SAMPLES && distance === NO_HIT; sample++) {
                const at = limit * sample / ORACLE_SAMPLES;
                if (!overlapsAt(part, at)) {
                    outside = at;
                    continue;
                }
                let inside = at;
                for (let step = 0; step < BISECTION_STEPS; step++) {
                    const middle = (outside + inside) / 2;
                    if (overlapsAt(part, middle)) inside = middle;
                    else outside = middle;
                }
                distance = inside;
            }
        }
        if (distance !== NO_HIT && (nearest === NO_HIT || distance < nearest)) nearest = distance;
    }
    return nearest;
}

function touchingAt(snapshot: OwnerSnapshot, cast: RandomCast, distance: number): boolean {
    const parts = snapshot.parts, [ox, oy, oz, dx, dy, dz] = flattened(snapshot, cast), probe = new ShapeRecords(ONE_SHAPE);
    probe.setSphere(START, ox + dx * distance, oy + dy * distance, oz + dz * distance, cast.radius + GRAZE_SLACK_UNITS);
    for (let part = 0; part < parts.count; part++) if (shapesOverlap(parts, part, probe, START)) return true;
    return false;
}

describe("PhysicsCasts", () => {
    test("a raycast reports the nearest owner, its distance, the point it touches and the outward normal there", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world);
        const near = sphereAt(world, "near", 5, 0, 0, 1), far = sphereAt(world, "far", 10, 0, 0, 1);
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([near, 4]);
        expectVec(casts.hit.point, 4, 0, 0);
        expectVec(casts.hit.normal, -1, 0, 0);
        expect(casts.raycast(vec(20, 0, 0), PLUS_X, Infinity)).toBe(false);
        expect(casts.raycast(vec(20, 0, 0), MINUS_X, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([far, 9]);
        expectVec(casts.hit.normal, 1, 0, 0);
        expect(casts.sphereCast(vec(0, 1.2, 0), 0.5, PLUS_X, Infinity)).toBe(true);
        expect(casts.hit.entity).toBe(near);
        expect(closeVec(casts.hit.point, 5 - Math.sqrt(1 - 1.2 * 1.2 / 1.5 / 1.5), 1.2 / 1.5, 0)).toBe(true);
    });

    test("the All forms list every owner on the path once, nearest first, ties by lower slot", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world), physics = () => world.resources.get(PhysicsWorld);
        const ball = sphereAt(world, "ball", 5, 0, 0, 1), crate = aabbAt(world, "crate", 10, 0, 0, 1), box = boxAt(world, "box", 15, 0, 0, 1);
        const twinA = sphereAt(world, "twinA", 20, 0, 0, 1), twinB = sphereAt(world, "twinB", 20, 0, 0, 1);
        sphereAt(world, "beside", 10, 5, 0, 1);
        world.step();
        const [first, second] = physics().ownerSlotOf(twinA) < physics().ownerSlotOf(twinB) ? [twinA, twinB] : [twinB, twinA];
        expect(allHits(casts, casts.raycastAll(ORIGIN, PLUS_X, Infinity))).toEqual([[ball, 4], [crate, 9], [box, 14], [first, 19], [second, 19]]);
        expect(allHits(casts, casts.sphereCastAll(ORIGIN, 0.5, PLUS_X, Infinity))).toEqual([[ball, 3.5], [crate, 8.5], [box, 13.5], [first, 18.5], [second, 18.5]]);
        expect(allHits(casts, casts.raycastAll(ORIGIN, PLUS_X, 9))).toEqual([[ball, 4], [crate, 9]]);
        expect(casts.raycast(vec(20, 0, 0), PLUS_Y, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([first, 0]);
    });

    test("the direction is normalised for the caller, against every shape", () => {
        const makers: ((world: World) => Entity)[] = [
            world => sphereAt(world, "ball", 5, 0, 0, 1),
            world => aabbAt(world, "crate", 5, 0, 0, 1),
            world => boxAt(world, "box", 5, 0, 0, 1),
        ];
        for (const make of makers) {
            const world = newWorldWithPhysics(), casts = casterIn(world), target = make(world);
            world.step();
            for (const direction of [vec(3, 0, 0), vec(0.001, 0, 0), vec(1e-30, 0, 0)]) {
                expect(casts.raycast(ORIGIN, direction, Infinity)).toBe(true);
                expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([target, 4]);
                expect(casts.sphereCast(ORIGIN, 0.5, direction, Infinity)).toBe(true);
                expect(casts.hit.distanceUnits).toBe(3.5);
            }
            expect(casts.raycast(vec(-5, -10, 0), vec(10, 10, 0), Infinity)).toBe(true);
            expect(casts.hit.entity).toBe(target);
            expect(casts.raycastAll(vec(5, -10, 0), vec(0, 2, 0), 9)).toBe(1);
            expect(casts.distanceAt(0)).toBe(9);
        }
    });

    test("a hit exactly at maxDistanceUnits counts, a hair short does not, and Infinity reaches anything ahead", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world);
        sphereAt(world, "ball", 5, 0, 0, 1);
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, 4)).toBe(true);
        expect(casts.raycast(ORIGIN, PLUS_X, 4 - JUST_SHORT_UNITS)).toBe(false);
        expect(casts.raycastAll(ORIGIN, PLUS_X, 4)).toBe(1);
        expect(casts.raycastAll(ORIGIN, PLUS_X, 4 - JUST_SHORT_UNITS)).toBe(0);
        expect(casts.sphereCast(ORIGIN, 0.5, PLUS_X, 3.5)).toBe(true);
        expect(casts.sphereCast(ORIGIN, 0.5, PLUS_X, 3.5 - JUST_SHORT_UNITS)).toBe(false);
        expect(casts.raycast(vec(-1e9, 0, 0), PLUS_X, Infinity)).toBe(true);
        expect(casts.raycast(ORIGIN, PLUS_X, 0)).toBe(false);
    });

    test("a cast that starts inside an owner hits it at distance 0, at the origin, facing back along the direction", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world);
        const box = boxAt(world, "box", 5, 0, 0, 1), crate = aabbAt(world, "crate", 10, 0, 0, 1);
        world.step();
        expect(casts.raycast(vec(5, 0.5, 0), PLUS_Y, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([box, 0]);
        expectVec(casts.hit.point, 5, 0.5, 0);
        expectVec(casts.hit.normal, 0, -1, 0);
        expect(casts.raycast(vec(6, 0, 0), PLUS_X, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([box, 0]);
        expect(casts.sphereCast(vec(8.7, 0, 0), 0.5, PLUS_X, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([crate, 0]);
        expectVec(casts.hit.point, 8.7, 0, 0);
        expectVec(casts.hit.normal, -1, 0, 0);
        expect(allHits(casts, casts.sphereCastAll(vec(5, 0, 0), 0.5, PLUS_X, Infinity))).toEqual([[box, 0], [crate, 3.5]]);
    });

    test("a sphere cast of radius 0 equals the raycast", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world), random = new Mulberry32Random(SCENE_SEED);
        const entities = buildScene(world, random, SINGLES / 4, BODIES / 4, FIELD_UNITS / 2);
        world.step();
        let found = 0;
        for (let k = 0; k < EQUAL_RAYS; k++) {
            const {origin, direction, max} = randomCastIn(random, FIELD_UNITS / 2, KEEP_Z, entities);
            const ray = casts.raycast(origin, direction, max), rayHit = ray ? [casts.hit.entity, casts.hit.distanceUnits, ...Vec.toArray(casts.hit.point), ...Vec.toArray(casts.hit.normal)] : [];
            const sphere = casts.sphereCast(origin, RAY, direction, max), sphereHit = sphere ? [casts.hit.entity, casts.hit.distanceUnits, ...Vec.toArray(casts.hit.point), ...Vec.toArray(casts.hit.normal)] : [];
            expect(sphereHit).toEqual(rayHit);
            expect(casts.sphereCastAll(origin, RAY, direction, max)).toBe(casts.raycastAll(origin, direction, max));
            if (ray) found++;
        }
        expect(found).toBeGreaterThan(EQUAL_RAYS / 4);
    });

    test("a compound owner is reported once, at the distance of its nearest part", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world);
        const body = bodyAt(world, "body", 0);
        partOf(world, body, "front", 5, new SphereCollider(1));
        partOf(world, body, "back", 8, new BoxCollider(1, 1, 1));
        const wall = aabbAt(world, "wall", 20, 0, 0, 1);
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([body, 4]);
        expect(allHits(casts, casts.raycastAll(ORIGIN, PLUS_X, Infinity))).toEqual([[body, 4], [wall, 19]]);
        expect(casts.raycast(vec(18, 0, 0), MINUS_X, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([body, 9]);
        expectVec(casts.hit.normal, 1, 0, 0);
    });

    test("a sheared floor is hit at its drawn top surface, and overlaps agree with that surface", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world), em = world.entityManager;
        const floor = em.createEntity("floor", [new LocalPosition(), new LocalScale(1, 1, FLOOR_STRETCH_Z), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        const turn = FLOOR_TURN_RADIANS / 2;
        em.createEntity("slab", [new LocalPosition(), new LocalRotation(Math.sin(turn), 0, 0, Math.cos(turn)), new BoxCollider(FLOOR_HALF_X, FLOOR_HALF_Y, FLOOR_HALF_Z), new Parent(floor)]);
        world.step();
        expect(casts.raycast(vec(0, RAY_HEIGHT_UNITS, 0), MINUS_Y, Infinity)).toBe(true);
        expect(casts.hit.entity).toBe(floor);
        expect(casts.hit.distanceUnits).toBeCloseTo(RAY_HEIGHT_UNITS - FLOOR_TOP_Y, FLOAT32_DIGITS);
        expectVec(casts.hit.point, 0, FLOOR_TOP_Y, 0);
        const physics = world.resources.get(PhysicsWorld);
        expect(physics.overlapSphere(0, FLOOR_TOP_Y + PROBE_GAP_UNITS, 0, PROBE_RADIUS_UNITS)).toBe(0);
        expect(physics.overlapSphere(0, FLOOR_TOP_Y - PROBE_GAP_UNITS, 0, PROBE_RADIUS_UNITS)).toBe(1);
        expect(physics.entityOf(physics.hits[0])).toBe(floor);
    });

    test("ignoring any collider of a body skips the whole body, and an entity with no owner slot ignores nothing", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world), em = world.entityManager;
        const body = bodyAt(world, "body", 0);
        const hand = partOf(world, body, "hand", 5, new SphereCollider(1)), foot = partOf(world, body, "foot", 7, new SphereCollider(1));
        const wall = aabbAt(world, "wall", 12, 0, 0, 1), plain = em.createEntity("plain", [new LocalPosition()]);
        world.step();
        for (const ignore of [hand, foot, body]) {
            expect(casts.raycast(ORIGIN, PLUS_X, Infinity, ignore)).toBe(true);
            expect(casts.hit.entity).toBe(wall);
            expect(allHits(casts, casts.sphereCastAll(ORIGIN, 0.5, PLUS_X, Infinity, ignore))).toEqual([[wall, 10.5]]);
        }
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity, plain)).toBe(true);
        expect(casts.hit.entity).toBe(body);
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity, wall)).toBe(true);
        expect(casts.hit.entity).toBe(body);
        expect(casts.raycastAll(ORIGIN, PLUS_X, Infinity, wall)).toBe(1);
    });

    test("targets and targetsWithout choose owners by the owner entity's components", () => {
        const world = newWorldWithPhysics(), casts = world.getOrCreateSystem(EnemyCaster).casts, em = world.entityManager;
        sphereAt(world, "rock", 2, 0, 0, 0.5);
        sphereAt(world, "spent", 4, 0, 0, 0.5, new Enemy(), new Spent());
        const enemy = sphereAt(world, "enemy", 6, 0, 0, 0.5, new Enemy());
        const squad = bodyAt(world, "squad", 10, new Enemy());
        partOf(world, squad, "member", 0, new SphereCollider(0.5));
        partOf(world, squad, "tagged", 4, new SphereCollider(0.5), new Enemy());
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([enemy, 5.5]);
        expect(allHits(casts, casts.raycastAll(ORIGIN, PLUS_X, Infinity))).toEqual([[enemy, 5.5], [squad, 9.5]]);
        em.addComponent(enemy, new Spent());
        em.removeComponent(squad, Enemy);
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(false);
        expect(casts.raycastAll(ORIGIN, PLUS_X, Infinity)).toBe(0);
    });

    test("an owner destroyed after the snapshot fails a non-empty filter, while an unfiltered caster still sees it", () => {
        const world = newWorldWithPhysics(), em = world.entityManager, plain = casterIn(world), solid = world.getOrCreateSystem(SolidCaster).casts;
        const rock = sphereAt(world, "rock", 5, 0, 0, 1), wall = aabbAt(world, "wall", 10, 0, 0, 1);
        world.step();
        em.destroyEntity(rock);
        expect(plain.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        expect(plain.hit.entity).toBe(rock);
        expect(solid.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        expect(solid.hit.entity).toBe(wall);
        expect(allHits(solid, solid.raycastAll(ORIGIN, PLUS_X, Infinity))).toEqual([[wall, 9]]);
    });

    test("triggers are hit like any owner, and targetsWithout Trigger looks through them", () => {
        const world = newWorldWithPhysics(), plain = casterIn(world), solid = world.getOrCreateSystem(SolidCaster).casts;
        const sensor = sphereAt(world, "sensor", 3, 0, 0, 1, new Trigger());
        const body = bodyAt(world, "body", 0);
        const zone = partOf(world, body, "zone", 7, new SphereCollider(1), new Trigger());
        partOf(world, body, "hull", 11, new SphereCollider(1));
        world.step();
        expect(allHits(plain, plain.raycastAll(ORIGIN, PLUS_X, Infinity))).toEqual([[sensor, 2], [zone, 6], [body, 10]]);
        expect(solid.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        expect([solid.hit.entity, solid.hit.distanceUnits]).toEqual([body, 10]);
        expect(allHits(solid, solid.raycastAll(ORIGIN, PLUS_X, Infinity))).toEqual([[body, 10]]);
    });

    test("with ignoreZ the origin and direction lose z, and distances are measured in the plane", () => {
        const world = newWorldWithPhysics(IGNORE_Z), casts = casterIn(world);
        const deep = sphereAt(world, "deep", 5, 0, 7, 1);
        expect(() => casts.raycast(ORIGIN, vec(0, 0, 1), Infinity)).toThrow("ignoreZ");
        world.step();
        expect(casts.raycast(vec(0, 0, -3), vec(1, 0, 5), Infinity)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([deep, 4]);
        expectVec(casts.hit.point, 4, 0, 0);
        expectVec(casts.hit.normal, -1, 0, 0);
        expect(allHits(casts, casts.sphereCastAll(vec(0, 0, 40), 0.5, vec(2, 0, -9), Infinity))).toEqual([[deep, 3.5]]);
        expect(() => casts.raycast(ORIGIN, vec(0, 0, 1), Infinity)).toThrow("ignoreZ");
        expect(() => casts.sphereCastAll(ORIGIN, 1, vec(0, 0, -2), Infinity)).toThrow("sphereCastAll");
    });

    test("bad arguments throw, naming the call and the argument", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world);
        sphereAt(world, "ball", 5, 0, 0, 1);
        world.step();
        expect(() => casts.raycast(ORIGIN, ORIGIN, Infinity)).toThrow("PhysicsCasts.raycast needs a direction of finite, non-zero length");
        expect(() => casts.raycast(ORIGIN, vec(Number.NaN, 0, 0), Infinity)).toThrow("non-zero length");
        expect(() => casts.raycastAll(ORIGIN, PLUS_X, -1)).toThrow("PhysicsCasts.raycastAll needs maxDistanceUnits >= 0");
        expect(() => casts.raycast(ORIGIN, PLUS_X, Number.NaN)).toThrow("maxDistanceUnits");
        expect(() => casts.sphereCast(ORIGIN, -0.5, PLUS_X, Infinity)).toThrow("PhysicsCasts.sphereCast needs radiusUnits >= 0");
        expect(() => casts.sphereCastAll(ORIGIN, Number.NaN, PLUS_X, Infinity)).toThrow("radiusUnits");
        expect(() => casts.raycast(vec(Infinity, 0, 0), PLUS_X, Infinity)).toThrow("finite origin");
    });

    test("hit throws when there was no cast, the last cast found nothing or was an All form, or the tick moved on", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world);
        sphereAt(world, "ball", 5, 0, 0, 1);
        sphereAt(world, "other", 9, 0, 0, 1);
        expect(() => casts.hit).toThrow("PhysicsCasts.hit read before any cast");
        world.step();
        expect(casts.raycast(ORIGIN, MINUS_X, Infinity)).toBe(false);
        expect(() => casts.hit).toThrow("PhysicsCasts.hit read after raycast found nothing");
        expect(casts.sphereCast(ORIGIN, 0.5, PLUS_X, Infinity)).toBe(true);
        expect(casts.hit.distanceUnits).toBe(3.5);
        expect(casts.raycastAll(ORIGIN, PLUS_X, Infinity)).toBe(2);
        expect(() => casts.hit).toThrow("PhysicsCasts.hit read after raycastAll, which reports through entityAt and distanceAt");
        expect(casts.sphereCast(ORIGIN, 0.5, PLUS_X, Infinity)).toBe(true);
        world.step();
        expect(() => casts.hit).toThrow(`PhysicsCasts.hit read in tick ${world.time.tickCount}, but its sphereCast ran in tick ${world.time.tickCount - 1}`);
    });

    test("entityAt and distanceAt throw unless the last cast was an All form this tick and k is in range", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world);
        sphereAt(world, "ball", 5, 0, 0, 1);
        sphereAt(world, "other", 9, 0, 0, 1);
        expect(() => casts.entityAt(0)).toThrow("PhysicsCasts.entityAt read before any cast");
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        expect(() => casts.entityAt(0)).toThrow("PhysicsCasts.entityAt read after raycast, which reports through hit");
        expect(() => casts.distanceAt(0)).toThrow("PhysicsCasts.distanceAt read after raycast");
        expect(casts.sphereCastAll(ORIGIN, 0.5, PLUS_X, Infinity)).toBe(2);
        expect([casts.distanceAt(0), casts.distanceAt(1)]).toEqual([3.5, 7.5]);
        expect(() => casts.entityAt(2)).toThrow("PhysicsCasts.entityAt(2) is outside [0, 2) of the last sphereCastAll");
        expect(() => casts.distanceAt(-1)).toThrow("PhysicsCasts.distanceAt(-1) is outside [0, 2)");
        expect(() => casts.entityAt(0.5)).toThrow("outside [0, 2)");
        expect(casts.raycastAll(ORIGIN, MINUS_X, Infinity)).toBe(0);
        expect(() => casts.entityAt(0)).toThrow("PhysicsCasts.entityAt(0) is outside [0, 0) of the last raycastAll");
        expect(casts.raycastAll(ORIGIN, PLUS_X, Infinity)).toBe(2);
        world.step();
        expect(() => casts.distanceAt(0)).toThrow(`PhysicsCasts.distanceAt read in tick ${world.time.tickCount}, but its raycastAll ran in tick ${world.time.tickCount - 1}`);
    });

    test("a cast before physics has run this tick finds nothing", () => {
        const world = newWorldWithPhysics(), early = world.getOrCreateSystem(EarlyCaster), casts = casterIn(world);
        sphereAt(world, "ball", 5, 0, 0, 1);
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(false);
        world.step();
        expect([early.found, early.count]).toEqual([false, 0]);
        world.step();
        expect([early.found, early.count]).toEqual([false, 0]);
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
    });

    test("without PHYSICS_SYSTEMS a cast throws, naming them", () => {
        const world = new World({platform: new MemoryPlatform()}), casts = casterIn(world);
        expect(() => casts.raycast(ORIGIN, PLUS_X, Infinity)).toThrow("PHYSICS_SYSTEMS");
        expect(() => casts.sphereCastAll(ORIGIN, 1, PLUS_X, Infinity)).toThrow("PHYSICS_SYSTEMS");
    });

    test("with the physics group gated off or disabled, casts find nothing", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world), em = world.entityManager;
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(false);
        expect(casts.raycastAll(ORIGIN, PLUS_X, Infinity)).toBe(0);
        const ball = sphereAt(world, "ball", 5, 0, 0, 1);
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        em.removeComponent(ball, SphereCollider);
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(false);
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(false);
        expect(casts.sphereCastAll(ORIGIN, 1, PLUS_X, Infinity)).toBe(0);
        em.addComponent(ball, new SphereCollider(1));
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        world.tryGetSystem(PhysicsSystemGroup)!.enabled = DISABLED;
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(false);
    });

    test("with bodies but no colliders the group runs on an empty snapshot, and casts find nothing", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world), em = world.entityManager;
        bodyAt(world, "anchor", 5);
        const ball = sphereAt(world, "ball", 5, 0, 0, 1);
        world.step();
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(true);
        em.removeComponent(ball, SphereCollider);
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(true);
        expect(world.resources.get(PhysicsWorld).isCurrent()).toBe(true);
        expect(casts.raycast(ORIGIN, PLUS_X, Infinity)).toBe(false);
        expect(casts.sphereCast(ORIGIN, 1, PLUS_X, Infinity)).toBe(false);
        expect(casts.raycastAll(ORIGIN, PLUS_X, Infinity)).toBe(0);
        expect(casts.sphereCastAll(ORIGIN, 1, PLUS_X, Infinity)).toBe(0);
    });

    for (const ignoreZ of [KEEP_Z, IGNORE_Z]) {
        test(`over ~1,000 owners with compounds, triggers and turned boxes, BVH casts match brute force over every part${ignoreZ ? " with ignoreZ" : ""}`, () => {
            const world = newWorldWithPhysics(ignoreZ), plain = casterIn(world), solid = world.getOrCreateSystem(SolidCaster).casts, em = world.entityManager;
            const random = new Mulberry32Random(SCENE_SEED + (ignoreZ ? 1 : 0)), entities = buildScene(world, random, SINGLES, BODIES, FIELD_UNITS);
            world.step();
            const physics = world.resources.get(PhysicsWorld), castRandom = new Mulberry32Random(CAST_SEED), mismatches: string[] = [];
            expect(physics.latestSnapshot.slots.liveCount).toBeGreaterThan(SINGLES + BODIES / 2);
            let found = 0;
            for (let k = 0; k < CASTS; k++) {
                const cast = randomCastIn(castRandom, FIELD_UNITS, ignoreZ, entities);
                mismatches.push(...castMismatches(plain, physics, cast, () => true, `cast ${k} plain`));
                mismatches.push(...castMismatches(solid, physics, cast, owner => !em.hasComponent(owner, Trigger), `cast ${k} solid`));
                if (bruteForceHits(physics, cast, () => true).length > 0) found++;
            }
            expect(mismatches.slice(0, MATCH_SAMPLES)).toEqual([]);
            expect(found).toBeGreaterThan(CASTS * MIN_FOUND_SHARE);
        });
    }

    for (const ignoreZ of [KEEP_Z, IGNORE_Z]) {
        test(`closest distances agree with the smallest distance where shapesOverlap first holds, over seeded scenes${ignoreZ ? " with ignoreZ" : ""}`, () => {
            const world = newWorldWithPhysics(ignoreZ), casts = casterIn(world), random = new Mulberry32Random(ORACLE_SEED + (ignoreZ ? 1 : 0));
            const entities = buildScene(world, random, ORACLE_SINGLES, ORACLE_BODIES, ORACLE_FIELD_UNITS);
            world.step();
            const snapshot = world.resources.get(PhysicsWorld).latestSnapshot, failures: string[] = [];
            let hits = 0, grazes = 0;
            for (let k = 0; k < ORACLE_CASTS; k++) {
                const cast = {...randomCastIn(random, ORACLE_FIELD_UNITS * 2, ignoreZ, entities), max: ORACLE_LIMIT_UNITS, ignore: undefined};
                const found = cast.radius === RAY ? casts.raycast(cast.origin, cast.direction, cast.max) : casts.sphereCast(cast.origin, cast.radius, cast.direction, cast.max);
                const exact = found ? casts.hit.distanceUnits : NO_HIT, reference = referenceDistance(snapshot, cast);
                if (exact === NO_HIT) {
                    if (reference !== NO_HIT) failures.push(`cast ${k}: missed a hit at ${reference}`);
                    continue;
                }
                hits++;
                if (reference === NO_HIT || exact < reference - ORACLE_TOLERANCE_UNITS) {
                    if (touchingAt(snapshot, cast, exact)) grazes++;
                    else failures.push(`cast ${k}: reported ${exact} where nothing touches`);
                } else if (Math.abs(exact - reference) > ORACLE_TOLERANCE_UNITS) failures.push(`cast ${k}: ${exact} vs ${reference}`);
            }
            expect(failures.slice(0, MATCH_SAMPLES)).toEqual([]);
            expect(hits).toBeGreaterThan(ORACLE_CASTS / 4);
            expect(grazes).toBeLessThan(ORACLE_CASTS * MAX_GRAZE_SHARE);
        });
    }
});
