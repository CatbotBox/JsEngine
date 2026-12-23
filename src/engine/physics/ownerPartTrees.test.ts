import {describe, expect, test} from "../testing/harness";
import {casterIn, FixedStepMotionSystem, hitEntities, newWorldWithPhysics, newWorldWithRigidBodies, physicsOf, positionAt, rotationAt, runTicks, velocityAt, velocityOf} from "../testing/physicsTestRig";
import {Component} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import type {World} from "../core/world";
import {Mulberry32Random} from "../math/randomSource";
import {Vec} from "../math/types/vec";
import {AngularVelocity} from "../motion/angularVelocity";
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
import {installPartTrees, NO_PART_TREES, PART_TREE_MIN_PARTS} from "./ownerPartTrees";
import type {OwnerPartTrees} from "./ownerPartTrees";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsWorld} from "./physicsWorld";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";
import {SphereCollider} from "./sphereCollider";

const KEEP_Z = false, IGNORE_Z = true;
const BELOW_FIRST = true, ABOVE_FIRST = false;
const TREES_FROM_PARTS = 3;
const SCENE_SEED = 2024, COMPOUNDS = 12, SINGLES = 120, FIELD_UNITS = 40, DEPTH_UNITS = 6, MAX_PARTS = 30, PART_REACH_UNITS = 16;
const MIN_HALF_UNITS = 0.3, MAX_HALF_UNITS = 1.4;
const TICKS = 12, CASTS_PER_TICK = 40, QUERIES_PER_TICK = 40, MAX_CAST_RADIUS_UNITS = 1.5, RAY_SHARE = 0.5, INFINITE_SHARE = 0.3, IGNORE_SHARE = 0.2, CAST_REACH_UNITS = 60;
const STEP_UNITS = 0.3, SPAWN_SHARE = 0.25, DESPAWN_SHARE = 0.2, REPARENT_SHARE = 0.2, PROBE_SHARE = 0.2;
const KINDS = 4, SPHERE_KIND = 0, AABB_KIND = 1, BOX_KIND = 2;
const MIN_HITS = 50, MIN_CONTACTS = 20;
const TIE_DISTANCE_UNITS = 5, TIE_RADIUS_UNITS = 1, FILLER_Y = 50;
const ALONG_X = Vec.alloc3(1, 0, 0), ORIGIN = Vec.alloc3(0, 0, 0);
const UP: readonly number[] = [0, 1, 0], DOWN: readonly number[] = [0, -1, 0];
const ROW_PARTS = 9, ROW_SPACING_UNITS = 3, SPREAD_FACTOR = 10, SMALL_STEP_UNITS = 0.01, PROBE_UNITS = 0.1;
const FLOOR_TILES = 20, TILE_HALF_UNITS = 0.5, FLOOR_HALF_DEPTH_UNITS = 6;
const BALL_RADIUS_UNITS = 0.5, FALLING_BODIES = 6, FALLING_PARTS = 5, FALL_TICKS = 40, SPREAD_UNITS = 1.5;

class Probe extends Component {
}

class Prober extends System {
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

function treesIn(world: World, minParts: number): OwnerPartTrees {
    const trees = installPartTrees(world.resources.getOrCreate(PhysicsWorld).latestSnapshot);
    trees.minParts = minParts;
    return trees;
}

function newWorld(minParts: number, ignoreZ: boolean = KEEP_Z): World {
    const world = newWorldWithPhysics();
    createSystems(world, CAPSULE_COLLIDER_SYSTEMS);
    world.resources.getOrCreate(PhysicsSettings).ignoreZ = ignoreZ;
    treesIn(world, minParts);
    return world;
}

function turned(random: Mulberry32Random): LocalRotation {
    const q = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() - 0.5], length = Math.hypot(...q);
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

function staticBody(): Component[] {
    return [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)];
}

function create(scene: Scene, name: string, components: Component[]): Entity {
    const entity = scene.world.entityManager.createEntity(name, components);
    scene.ids.set(entity, scene.ids.size);
    return entity;
}

function spawnPart(scene: Scene, random: Mulberry32Random, body: Entity, x: number, y: number, z: number): void {
    const probe = random.next() < PROBE_SHARE ? [new Probe()] : [];
    scene.parts.push(create(scene, "part", [new LocalPosition(x, y, z), new LocalToWorld(), ...collider(random), new Parent(body), ...probe]));
}

function buildScene(minParts: number, ignoreZ: boolean): Scene {
    const random = new Mulberry32Random(SCENE_SEED), between = (min: number, max: number) => min + random.next() * (max - min), world = newWorld(minParts, ignoreZ);
    const scene: Scene = {world, physics: physicsOf(world), prober: world.getOrCreateSystem(Prober), bodies: [], parts: [], singles: [], ids: new Map()};
    const place = () => new LocalPosition(between(0, FIELD_UNITS), between(0, FIELD_UNITS), between(0, DEPTH_UNITS));
    for (let c = 0; c < COMPOUNDS; c++) {
        const body = create(scene, "body", [place(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        scene.bodies.push(body);
        const count = 1 + Math.floor(random.next() * MAX_PARTS), dx = between(-1, 1), dy = between(-1, 1);
        for (let k = 0; k < count; k++) {
            const t = k / MAX_PARTS * PART_REACH_UNITS;
            spawnPart(scene, random, body, dx * t + between(-1, 1), dy * t + between(-1, 1), between(-1, 1));
        }
    }
    for (let s = 0; s < SINGLES; s++) scene.singles.push(create(scene, "single", [place(), new LocalToWorld(), ...collider(random), new Probe()]));
    return scene;
}

function stepScene(scene: Scene, random: Mulberry32Random): void {
    const em = scene.world.entityManager, between = (min: number, max: number) => min + random.next() * (max - min);
    for (const mover of [...scene.singles, ...scene.bodies]) {
        const position = em.getComponent<LocalPosition>(mover, LocalPosition)!;
        position.x += between(-STEP_UNITS, STEP_UNITS);
        position.y += between(-STEP_UNITS, STEP_UNITS);
    }
    for (const body of scene.bodies) {
        if (random.next() < SPAWN_SHARE) spawnPart(scene, random, body, between(-PART_REACH_UNITS, PART_REACH_UNITS), between(-PART_REACH_UNITS, PART_REACH_UNITS), 0);
        if (random.next() < DESPAWN_SHARE) em.destroyEntity(scene.parts.splice(Math.floor(random.next() * scene.parts.length), 1)[0]);
        if (random.next() < REPARENT_SHARE) em.setComponent(scene.parts[Math.floor(random.next() * scene.parts.length)], new Parent(body));
    }
    scene.world.step();
}

function observe(scene: Scene, random: Mulberry32Random): unknown[] {
    const between = (min: number, max: number) => min + random.next() * (max - min), physics = scene.physics, casts = casterIn(scene.world), seen: unknown[] = [];
    const id = (entity: Entity): number => scene.ids.get(entity)!, hitIds = (count: number) => hitEntities(physics, count).map(id);
    const contactIds = (list: ReadonlyContactList) => Array.from({length: list.count}, (_, k) => [id(list.subjectAt(k)), id(list.otherAt(k))]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const pairs = physics.pairs(), contacts = scene.prober.contacts.update();
    seen.push(Array.from({length: pairs.pairCount}, (_, k) => [id(physics.entityOf(pairs.pairA[k])), id(physics.entityOf(pairs.pairB[k]))]));
    seen.push(contactIds(contacts.entered), contactIds(contacts.stayed), contactIds(contacts.exited));
    for (const part of scene.parts) seen.push(hitIds(physics.overlapEntity(part)));
    for (let k = 0; k < QUERIES_PER_TICK; k++) {
        const x = between(0, FIELD_UNITS), y = between(0, FIELD_UNITS), z = between(0, DEPTH_UNITS), half = between(MIN_HALF_UNITS, MAX_HALF_UNITS);
        seen.push(hitIds(physics.overlapSphere(x, y, z, half)), hitIds(physics.overlapAABB(x, y, z, x + half, y + half, z + half)));
        seen.push(hitIds(physics.overlapBox(Vec.alloc3(x, y, z), Vec.alloc3(half, 2 * half, half), turned(random).xyzw)));
    }
    for (let k = 0; k < CASTS_PER_TICK; k++) {
        const origin = Vec.alloc3(between(-FIELD_UNITS / 2, FIELD_UNITS * 1.5), between(-FIELD_UNITS / 2, FIELD_UNITS * 1.5), between(0, DEPTH_UNITS));
        const direction = Vec.alloc3(between(-1, 1), between(-1, 1), between(-0.2, 0.2)), radius = random.next() < RAY_SHARE ? 0 : between(0, MAX_CAST_RADIUS_UNITS);
        const reach = random.next() < INFINITE_SHARE ? Infinity : CAST_REACH_UNITS;
        const ignore = random.next() < IGNORE_SHARE ? scene.parts[Math.floor(random.next() * scene.parts.length)] : undefined;
        if (casts.sphereCast(origin, radius, direction, reach, ignore)) {
            const hit = casts.hit;
            seen.push([id(hit.entity), hit.distanceUnits, ...Vec.toArray(hit.point), ...Vec.toArray(hit.normal)]);
        }
        const count = casts.sphereCastAll(origin, radius, direction, reach, ignore);
        seen.push(Array.from({length: count}, (_, i) => [id(casts.entityAt(i)), casts.distanceAt(i)]));
    }
    return seen;
}

function tieNormal(minParts: number, belowFirst: boolean): number[] {
    const world = newWorld(minParts), em = world.entityManager, casts = casterIn(world), body = em.createEntity("body", staticBody());
    const ys = belowFirst ? [-TIE_RADIUS_UNITS, TIE_RADIUS_UNITS] : [TIE_RADIUS_UNITS, -TIE_RADIUS_UNITS];
    for (const y of [...ys, FILLER_Y]) em.createEntity("part", [new LocalPosition(TIE_DISTANCE_UNITS, y, 0), new LocalToWorld(), new SphereCollider(TIE_RADIUS_UNITS), new Parent(body)]);
    world.step();
    expect(casts.raycast(ORIGIN, ALONG_X, Infinity)).toBe(true);
    expect(casts.hit.distanceUnits).toBe(TIE_DISTANCE_UNITS);
    return Vec.toArray(casts.hit.normal);
}

function bodyWithRow(world: World, parts: number, y: number = 0): Entity[] {
    const body = world.entityManager.createEntity("body", staticBody());
    return Array.from({length: parts}, (_, k) => world.entityManager.createEntity("part", [new LocalPosition(k * ROW_SPACING_UNITS, y, 0), new LocalToWorld(), new SphereCollider(), new Parent(body)]));
}

function fallingCompounds(minParts: number, ignoreZ: boolean): {trees: OwnerPartTrees, states: number[][]} {
    const world = newWorldWithRigidBodies(FixedStepMotionSystem, settings => settings.ignoreZ = ignoreZ), em = world.entityManager, random = new Mulberry32Random(SCENE_SEED);
    createSystems(world, CAPSULE_COLLIDER_SYSTEMS);
    const trees = treesIn(world, minParts), floor = em.createEntity("floor", staticBody()), spread = () => (random.next() - 0.5) * SPREAD_UNITS;
    for (let k = 0; k < FLOOR_TILES; k++) em.createEntity("tile", [new LocalPosition(k * 2 * TILE_HALF_UNITS, -TILE_HALF_UNITS, 0), new AABBCollider(TILE_HALF_UNITS, TILE_HALF_UNITS, FLOOR_HALF_DEPTH_UNITS), new Parent(floor)]);
    const bodies = Array.from({length: FALLING_BODIES}, (_, b) => {
        const body = em.createEntity("body", [new LocalPosition(b * 3 + 2, 3, 0), new LocalRotation(), new LocalToWorld(), velocityOf(1 - b, -3, 0), new AngularVelocity(), new PhysicsBody()]);
        for (let p = 0; p < FALLING_PARTS; p++) em.createEntity("part", [new LocalPosition(spread(), spread(), spread()), ...collider(random), new Parent(body)]);
        return body;
    });
    bodies.push(em.createEntity("ball", [new LocalPosition(FALLING_BODIES * 3, 1, 0), new LocalRotation(), new LocalToWorld(), velocityOf(0, -3, 0), new AngularVelocity(), new PhysicsBody(), new SphereCollider(BALL_RADIUS_UNITS)]));
    const states = Array.from({length: FALL_TICKS}, () => {
        runTicks(world, 1);
        return bodies.flatMap(body => [...positionAt(world, body), ...rotationAt(world, body), ...velocityAt(world, body)]);
    });
    expect(bodies.some(body => positionAt(world, body)[1] > 0)).toBe(true);
    return {trees, states};
}

describe("OwnerPartTrees", () => {
    for (const ignoreZ of [KEEP_Z, IGNORE_Z]) {
        const plane = ignoreZ ? " ignoring z" : "";

        test(`casts, queries, pairs and contact events match the linear path while compound parts spawn, despawn and change body${plane}`, () => {
            const linear = buildScene(NO_PART_TREES, ignoreZ), trees = buildScene(TREES_FROM_PARTS, ignoreZ);
            const linearRandom = new Mulberry32Random(SCENE_SEED), treeRandom = new Mulberry32Random(SCENE_SEED);
            let hits = 0, contacts = 0;
            for (let tick = 0; tick < TICKS; tick++) {
                stepScene(linear, linearRandom);
                stepScene(trees, treeRandom);
                const expected = observe(linear, linearRandom);
                expect(observe(trees, treeRandom)).toEqual(expected);
                expect([linear.physics.latestSnapshot.partTrees!.hasTrees, trees.physics.latestSnapshot.partTrees!.hasTrees]).toEqual([false, true]);
                hits += expected.filter(entry => (entry as unknown[]).length > 0).length;
                contacts += linear.prober.contacts.stayed.count;
            }
            expect(hits).toBeGreaterThan(MIN_HITS);
            expect(contacts).toBeGreaterThan(MIN_CONTACTS);
        });

        test(`compound bodies and a ball falling onto a tiled floor move bitwise as on the linear path${plane}`, () => {
            const linear = fallingCompounds(NO_PART_TREES, ignoreZ), trees = fallingCompounds(TREES_FROM_PARTS, ignoreZ);
            expect([linear.trees.hasTrees, trees.trees.treeOwnerCount]).toEqual([false, FALLING_BODIES + 1]);
            expect(trees.states).toEqual(linear.states);
        });
    }

    test("a cast that meets two parts of one body at the same distance reports the part gathered first, as the linear path does", () => {
        for (const minParts of [NO_PART_TREES, TREES_FROM_PARTS]) expect([tieNormal(minParts, BELOW_FIRST), tieNormal(minParts, ABOVE_FIRST)]).toEqual([UP, DOWN]);
    });

    test("only RIGID_BODY_SYSTEMS turn trees on, for bodies with at least PART_TREE_MIN_PARTS parts", () => {
        const world = newWorldWithPhysics();
        bodyWithRow(world, PART_TREE_MIN_PARTS - 1);
        bodyWithRow(world, PART_TREE_MIN_PARTS, FIELD_UNITS);
        world.step();
        expect(physicsOf(world).latestSnapshot.partTrees).toBeUndefined();
        createSystems(world, RIGID_BODY_SYSTEMS);
        world.step();
        expect(physicsOf(world).latestSnapshot.partTrees!.treeOwnerCount).toBe(1);
    });

    test("a tree refits while its owner keeps its part count and rebuilds when the count changes or the refit grows loose", () => {
        const world = newWorld(TREES_FROM_PARTS), em = world.entityManager, trees = physicsOf(world).latestSnapshot.partTrees!, parts = bodyWithRow(world, ROW_PARTS);
        const moveParts = (xOf: (k: number) => number) => {
            parts.forEach((part, k) => em.getComponent<LocalPosition>(part, LocalPosition)!.x = xOf(k));
            world.step();
            return [physicsOf(world).overlapSphere(xOf(ROW_PARTS - 1), 0, 0, PROBE_UNITS), trees.rebuilds];
        };
        expect(moveParts(k => k * ROW_SPACING_UNITS)).toEqual([1, 1]);
        expect(moveParts(k => k * ROW_SPACING_UNITS + SMALL_STEP_UNITS)).toEqual([1, 1]);
        expect(moveParts(k => k * ROW_SPACING_UNITS * SPREAD_FACTOR)).toEqual([1, 2]);
        em.destroyEntity(parts.shift()!);
        world.step();
        expect(trees.rebuilds).toBe(3);
    });

    test("minParts below one is rejected at the next update", () => {
        const world = newWorld(0);
        bodyWithRow(world, ROW_PARTS);
        expect(() => world.step()).toThrow("minParts");
    });
});
