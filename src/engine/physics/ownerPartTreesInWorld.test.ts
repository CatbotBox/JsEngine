import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import {World} from "../core/world";
import {Mulberry32Random} from "../math/randomSource";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {AABBCollider} from "./aabbCollider";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {CapsuleCollider} from "./capsuleCollider";
import {CAPSULE_COLLIDER_SYSTEMS} from "./capsuleColliderSystems";
import {ContactEvents} from "./contactEvents";
import type {ReadonlyContactList} from "./contactList";
import {installPartTrees, PART_TREE_MIN_PARTS} from "./ownerPartTrees";
import {PhysicsBody} from "./physicsBody";
import {PhysicsCasts} from "./physicsCasts";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";
import {SphereCollider} from "./sphereCollider";

const TREES_FROM_PARTS = 3, LINEAR_PATH = undefined;
const SCENE_SEED = 2024, COMPOUNDS = 12, SINGLES = 120, FIELD_UNITS = 40, DEPTH_UNITS = 6, MAX_PARTS = 30, PART_REACH_UNITS = 16;
const MIN_HALF_UNITS = 0.3, MAX_HALF_UNITS = 1.4;
const TICKS = 12, CASTS_PER_TICK = 60, MAX_CAST_RADIUS_UNITS = 1.5, RAY_SHARE = 0.5, INFINITE_SHARE = 0.3, IGNORE_SHARE = 0.2, CAST_REACH_UNITS = 60;
const STEP_UNITS = 0.3, SPAWN_SHARE = 0.25, DESPAWN_SHARE = 0.2, REPARENT_SHARE = 0.2, PROBE_SHARE = 0.2;
const KINDS = 4, SPHERE_KIND = 0, AABB_KIND = 1, BOX_KIND = 2;
const MIN_HITS = 50, MIN_CONTACTS = 20;
const TIE_DISTANCE_UNITS = 5, TIE_RADIUS_UNITS = 1, FILLER_Y = 50;
const ALONG_X = Vec.alloc3(1, 0, 0), DOWN_Y = Vec.alloc3(0, -1, 0), ORIGIN = Vec.alloc3(0, 0, 0);
const WALL_PARTS = 2 * PART_TREE_MIN_PARTS, BRICK_HALF_UNITS = 0.5, BRICK_SPACING_UNITS = 1, WALL_START_X = -10, ABOVE_WALL_Y = 5;
const TOUCHED_BRICK = 7, DROPPED_ONTO_X = 10.25, PROBE_RADIUS_UNITS = 0.6, QUERY_RADIUS_UNITS = 0.3, CAST_RADIUS_UNITS = 0.2;
const UP: readonly number[] = [0, 1, 0], DOWN: readonly number[] = [0, -1, 0];

class Probe extends Component {
}

class Prober extends System {
    public readonly casts = new PhysicsCasts(this);
    public readonly contacts = new ContactEvents(this, [Probe]);

    onUpdate(): void {
    }
}

interface Scene {
    readonly world: World;
    readonly physics: PhysicsWorld;
    readonly prober: Prober;
    readonly bodies: Entity[];
    readonly parts: Entity[];
    readonly singles: Entity[];
    readonly ids: Map<Entity, number>;
}

function newWorld(treeMinPartsOrUndefined: number | undefined): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, CAPSULE_COLLIDER_SYSTEMS);
    if (treeMinPartsOrUndefined === undefined) return world;
    createSystems(world, RIGID_BODY_SYSTEMS);
    installPartTrees(world.resources.getOrCreate(PhysicsWorld).latestSnapshot).minParts = treeMinPartsOrUndefined;
    return world;
}

function turned(random: Mulberry32Random): LocalRotation {
    const q = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() - 0.5], length = Math.hypot(q[0], q[1], q[2], q[3]);
    return new LocalRotation(q[0] / length, q[1] / length, q[2] / length, q[3] / length);
}

function collider(random: Mulberry32Random): Component[] {
    const between = (min: number, max: number) => min + random.next() * (max - min), kind = Math.floor(random.next() * KINDS);
    const hx = between(MIN_HALF_UNITS, MAX_HALF_UNITS), hy = between(MIN_HALF_UNITS, MAX_HALF_UNITS), hz = between(MIN_HALF_UNITS, MAX_HALF_UNITS);
    if (kind === SPHERE_KIND) return [new SphereCollider(hx)];
    if (kind === AABB_KIND) return [new AABBCollider(hx, hy, hz)];
    if (kind === BOX_KIND) return [new BoxCollider(hx, hy, hz), turned(random)];
    return [new CapsuleCollider(hx, hy), turned(random)];
}

function create(scene: Scene, name: string, components: Component[]): Entity {
    const entity = scene.world.entityManager.createEntity(name, components);
    scene.ids.set(entity, scene.ids.size);
    return entity;
}

function idOf(scene: Scene, entity: Entity): number {
    const id = scene.ids.get(entity);
    if (id === undefined) throw new Error(`entity ${entity} was not created by the scene`);
    return id;
}

function spawnPart(scene: Scene, random: Mulberry32Random, body: Entity, x: number, y: number, z: number): void {
    const probe = random.next() < PROBE_SHARE ? [new Probe()] : [];
    scene.parts.push(create(scene, "part", [new LocalPosition(x, y, z), new LocalToWorld(), ...collider(random), new Parent(body), ...probe]));
}

function buildScene(treeMinPartsOrUndefined: number | undefined): Scene {
    const random = new Mulberry32Random(SCENE_SEED), between = (min: number, max: number) => min + random.next() * (max - min);
    const world = newWorld(treeMinPartsOrUndefined);
    const scene: Scene = {world, physics: world.resources.getOrCreate(PhysicsWorld), prober: world.getOrCreateSystem(Prober), bodies: [], parts: [], singles: [], ids: new Map()};
    for (let c = 0; c < COMPOUNDS; c++) {
        const body = create(scene, "body", [new LocalPosition(between(0, FIELD_UNITS), between(0, FIELD_UNITS), between(0, DEPTH_UNITS)), new LocalToWorld(),
            new PhysicsBody(BodyMotionType.Static)]);
        scene.bodies.push(body);
        const count = 1 + Math.floor(random.next() * MAX_PARTS), dx = between(-1, 1), dy = between(-1, 1);
        for (let k = 0; k < count; k++) {
            const t = k / MAX_PARTS * PART_REACH_UNITS;
            spawnPart(scene, random, body, dx * t + between(-1, 1), dy * t + between(-1, 1), between(-1, 1));
        }
    }
    for (let s = 0; s < SINGLES; s++) {
        scene.singles.push(create(scene, "single", [new LocalPosition(between(0, FIELD_UNITS), between(0, FIELD_UNITS), between(0, DEPTH_UNITS)), new LocalToWorld(),
            ...collider(random), new Probe()]));
    }
    return scene;
}

function stepScene(scene: Scene, random: Mulberry32Random): void {
    const em = scene.world.entityManager, between = (min: number, max: number) => min + random.next() * (max - min);
    for (const single of scene.singles) {
        const position = em.getComponent<LocalPosition>(single, LocalPosition)!;
        position.x += between(-STEP_UNITS, STEP_UNITS);
        position.y += between(-STEP_UNITS, STEP_UNITS);
    }
    for (const body of scene.bodies) {
        if (random.next() < SPAWN_SHARE) spawnPart(scene, random, body, between(-PART_REACH_UNITS, PART_REACH_UNITS), between(-PART_REACH_UNITS, PART_REACH_UNITS), 0);
        if (random.next() < DESPAWN_SHARE && scene.parts.length > 0) em.destroyEntity(scene.parts.splice(Math.floor(random.next() * scene.parts.length), 1)[0]);
        if (random.next() < REPARENT_SHARE && scene.parts.length > 0) em.setComponent(scene.parts[Math.floor(random.next() * scene.parts.length)], new Parent(body));
    }
    scene.world.step();
}

function idPairsOf(scene: Scene, list: ReadonlyContactList): number[][] {
    return Array.from({length: list.count}, (_, k) => [idOf(scene, list.subjectAt(k)), idOf(scene, list.otherAt(k))]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function observe(scene: Scene, random: Mulberry32Random): unknown[] {
    const between = (min: number, max: number) => min + random.next() * (max - min), physics = scene.physics, casts = scene.prober.casts, seen: unknown[] = [];
    const pairs = physics.pairs();
    const id = (entity: Entity): number => idOf(scene, entity);
    seen.push(Array.from({length: pairs.pairCount}, (_, k) => [id(physics.entityOf(pairs.pairA[k])), id(physics.entityOf(pairs.pairB[k]))]));
    for (const part of scene.parts) {
        const count = physics.overlapEntity(part);
        seen.push(Array.from(physics.hits.subarray(0, count), slot => id(physics.entityOf(slot))));
    }
    const contacts = scene.prober.contacts.update();
    seen.push(idPairsOf(scene, contacts.entered), idPairsOf(scene, contacts.stayed), idPairsOf(scene, contacts.exited));
    for (let k = 0; k < CASTS_PER_TICK; k++) {
        const origin = Vec.alloc3(between(-FIELD_UNITS / 2, FIELD_UNITS * 1.5), between(-FIELD_UNITS / 2, FIELD_UNITS * 1.5), between(0, DEPTH_UNITS));
        const direction = Vec.alloc3(between(-1, 1), between(-1, 1), between(-0.2, 0.2)), radius = random.next() < RAY_SHARE ? 0 : between(0, MAX_CAST_RADIUS_UNITS);
        const reach = random.next() < INFINITE_SHARE ? Infinity : CAST_REACH_UNITS;
        const ignore = random.next() < IGNORE_SHARE && scene.parts.length > 0 ? scene.parts[Math.floor(random.next() * scene.parts.length)] : undefined;
        if (casts.sphereCast(origin, radius, direction, reach, ignore)) {
            const hit = casts.hit;
            seen.push([id(hit.entity), hit.distanceUnits, ...Vec.toArray(hit.point), ...Vec.toArray(hit.normal)]);
        } else seen.push(null);
        const count = casts.sphereCastAll(origin, radius, direction, reach, ignore);
        seen.push(Array.from({length: count}, (_, i) => [id(casts.entityAt(i)), casts.distanceAt(i)]));
    }
    return seen;
}

function hitsIn(seen: readonly unknown[]): number {
    return seen.filter(entry => entry !== null && (!Array.isArray(entry) || entry.length > 0)).length;
}

function tieNormal(treeMinPartsOrUndefined: number | undefined, belowFirst: boolean): number[] {
    const world = newWorld(treeMinPartsOrUndefined), em = world.entityManager, prober = world.getOrCreateSystem(Prober);
    const body = em.createEntity("body", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
    const ys = belowFirst ? [-TIE_RADIUS_UNITS, TIE_RADIUS_UNITS] : [TIE_RADIUS_UNITS, -TIE_RADIUS_UNITS];
    for (const y of [...ys, FILLER_Y]) em.createEntity("part", [new LocalPosition(TIE_DISTANCE_UNITS, y, 0), new LocalToWorld(), new SphereCollider(TIE_RADIUS_UNITS), new Parent(body)]);
    world.step();
    expect(world.resources.get(PhysicsWorld).latestSnapshot.partTrees?.hasTrees === true).toBe(treeMinPartsOrUndefined !== LINEAR_PATH);
    expect(prober.casts.raycast(ORIGIN, ALONG_X, Infinity)).toBe(true);
    expect(prober.casts.hit.distanceUnits).toBe(TIE_DISTANCE_UNITS);
    return Vec.toArray(prober.casts.hit.normal);
}

function wallObservations(world: World, probe: Entity): unknown[] {
    const physics = world.resources.get(PhysicsWorld), casts = world.getOrCreateSystem(Prober).casts, seen: unknown[] = [physics.pairs().pairCount];
    seen.push(Array.from(physics.hits.subarray(0, physics.overlapEntity(probe)), slot => physics.entityOf(slot)));
    seen.push(Array.from(physics.hits.subarray(0, physics.overlapSphere(DROPPED_ONTO_X, 0, 0, QUERY_RADIUS_UNITS)), slot => physics.entityOf(slot)));
    for (const [origin, direction, radius] of [[Vec.alloc3(WALL_START_X, 0, 0), ALONG_X, 0], [Vec.alloc3(DROPPED_ONTO_X, ABOVE_WALL_Y, 0), DOWN_Y, CAST_RADIUS_UNITS]] as const) {
        expect(casts.sphereCast(origin, radius, direction, Infinity)).toBe(true);
        const hit = casts.hit;
        seen.push([hit.entity, hit.distanceUnits, ...Vec.toArray(hit.point), ...Vec.toArray(hit.normal)], casts.sphereCastAll(origin, radius, direction, Infinity));
    }
    return seen;
}

describe("OwnerPartTrees in a world", () => {
    test("a world with PHYSICS_SYSTEMS alone keeps the linear path, and creating RIGID_BODY_SYSTEMS turns trees on with the same results", () => {
        const world = newWorld(LINEAR_PATH), em = world.entityManager, snapshot = world.resources.getOrCreate(PhysicsWorld).latestSnapshot;
        const wall = em.createEntity("wall", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        for (let k = 0; k < WALL_PARTS; k++) {
            em.createEntity("brick", [new LocalPosition(k * BRICK_SPACING_UNITS, 0, 0), new LocalToWorld(),
                new BoxCollider(BRICK_HALF_UNITS, BRICK_HALF_UNITS, BRICK_HALF_UNITS), new Parent(wall)]);
        }
        const probe = em.createEntity("probe", [new LocalPosition(TOUCHED_BRICK * BRICK_SPACING_UNITS, 0, BRICK_HALF_UNITS + PROBE_RADIUS_UNITS / 2), new LocalToWorld(),
            new SphereCollider(PROBE_RADIUS_UNITS)]);
        world.step();
        expect(snapshot.partTrees).toBeUndefined();
        const linear = wallObservations(world, probe);
        expect(linear[1]).toEqual([wall]);
        createSystems(world, RIGID_BODY_SYSTEMS);
        world.step();
        expect(snapshot.partTrees!.treeOwnerCount).toBe(1);
        expect(wallObservations(world, probe)).toEqual(linear);
    });


    test("casts, pairs, overlapEntity and contact events match the linear path while compound parts spawn, despawn and change body", () => {
        const linear = buildScene(LINEAR_PATH), trees = buildScene(TREES_FROM_PARTS);
        const linearRandom = new Mulberry32Random(SCENE_SEED), treeRandom = new Mulberry32Random(SCENE_SEED);
        let hits = 0, contacts = 0, treeOwners = 0;
        for (let tick = 0; tick < TICKS; tick++) {
            stepScene(linear, linearRandom);
            stepScene(trees, treeRandom);
            expect(trees.parts.map(part => idOf(trees, part))).toEqual(linear.parts.map(part => idOf(linear, part)));
            treeOwners += trees.physics.latestSnapshot.partTrees!.treeOwnerCount;
            const expected = observe(linear, linearRandom);
            expect(observe(trees, treeRandom)).toEqual(expected);
            hits += hitsIn(expected);
            contacts += linear.prober.contacts.stayed.count;
        }
        expect(linear.physics.latestSnapshot.partTrees).toBeUndefined();
        expect(treeOwners).toBeGreaterThan(TICKS);
        expect(hits).toBeGreaterThan(MIN_HITS);
        expect(contacts).toBeGreaterThan(MIN_CONTACTS);
    });

    test("a cast that meets two parts of one body at the same distance reports the part gathered first, as the linear path does", () => {
        expect(tieNormal(TREES_FROM_PARTS, true)).toEqual(tieNormal(LINEAR_PATH, true));
        expect(tieNormal(TREES_FROM_PARTS, false)).toEqual(tieNormal(LINEAR_PATH, false));
        expect(tieNormal(TREES_FROM_PARTS, true)).toEqual(UP);
        expect(tieNormal(TREES_FROM_PARTS, false)).toEqual(DOWN);
    });
});
