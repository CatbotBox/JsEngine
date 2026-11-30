import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import type {Entity} from "../core/entity";
import {MAT4_FLOATS} from "../math/mat4Layout";
import {Mulberry32Random} from "../math/randomSource";
import {Vec} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {PairList} from "./bvh/pairList";
import {CAPSULE_SHAPE_EXTENSION} from "./capsuleShapeExtension";
import {installPartTrees, PART_TREE_MIN_PARTS} from "./ownerPartTrees";
import {OwnerSnapshot} from "./ownerSnapshot";
import {PhysicsSettings} from "./physicsSettings";
import {installShapeExtension} from "./shapeExtensions";
import {ShapeRecords} from "./shapeRecords";
import {dropCapsuleZ, setCapsuleFromMatrix, SHAPE_CAPSULE} from "./shapes/capsule";
import {ContactSolver} from "./solver/contactSolver";

installShapeExtension(SHAPE_CAPSULE, CAPSULE_SHAPE_EXTENSION);

type PartKind = "sphere" | "aabb" | "box" | "capsule";

interface Part {
    owner: Entity;
    readonly kind: PartKind;
    x: number;
    y: number;
    z: number;
    readonly turn: readonly number[];
    readonly halfX: number;
    readonly halfY: number;
    readonly halfZ: number;
}

const GENERATION = 1;
const START = 0, UNIT_SCALE = 1;
const KEEP_Z = false, IGNORE_Z = true;
const NO_CANDIDATE_FILTER = null;
const TREES_FROM_PARTS = 3;
const KINDS: readonly PartKind[] = ["sphere", "aabb", "box", "capsule"];
const NO_TURN: readonly number[] = [0, 0, 0, 1];
const FIELD_SEED = 9001, FIELD_OWNERS = 70, FIELD_UNITS = 60, DEPTH_UNITS = 8, FIELD_TICKS = 25;
const SINGLE_SHARE = 0.4, LONG_SHARE = 0.3, MAX_SHORT_PARTS = 6, MAX_LONG_PARTS = 48, LONG_REACH_UNITS = 40, SHORT_REACH_UNITS = 4;
const MIN_HALF_UNITS = 0.3, MAX_HALF_UNITS = 1.6, TURNED_SHARE = 0.5;
const JITTER_UNITS = 0.15, ADD_SHARE = 0.08, REMOVE_SHARE = 0.08, REPARENT_SHARE = 0.05, DESPAWN_SHARE = 0.02, SPAWN_SHARE = 0.03;
const QUERIES_PER_TICK = 40, MAX_QUERY_HALF_UNITS = 5;
const MIN_PAIRS = 50, MIN_QUERY_HITS = 50;
const SPHERE_QUERY = 0, AABB_QUERY = 1, BOX_QUERY = 2, QUERY_KINDS = 3, QUERY = 0, ONE_QUERY = 1;
const SPHERE_UNITS = 1, SPHERE_COUNT = 9, ROW_SPACING_UNITS = 3, SMALL_STEP_UNITS = 0.01, SPREAD_FACTOR = 10;
const THRESHOLD_COUNTS: readonly number[] = [1, 3, PART_TREE_MIN_PARTS - 1, PART_TREE_MIN_PARTS, 2 * PART_TREE_MIN_PARTS];
const SOLVER_SEED = 1717, SOLVER_TICKS = 6, FLOOR_TILES = 40, TILE_HALF_UNITS = 0.5, FLOOR_HALF_DEPTH_UNITS = 4, FLOOR_HALF_THICKNESS_UNITS = 0.5;
const DYNAMIC_OWNERS = 14, MAX_DYNAMIC_PARTS = 14, SINK_UNITS = 0.05, MAX_SPEED_UNITS_PER_SECOND = 1, PART_SPREAD_UNITS = 2, MAX_LIFT_UNITS = 2;
const STEP_SECONDS = 1 / 60, UNIT_MASS = 1;
const FLOOR = makeEntityHandle(1, GENERATION);

function ownerAt(index: number): Entity {
    return makeEntityHandle(index, GENERATION);
}

function gather(snapshot: OwnerSnapshot, parts: readonly Part[], ignoreZ: boolean): void {
    const matrix = new Float32Array(MAT4_FLOATS);
    snapshot.beginGather(ignoreZ);
    for (const kind of KINDS) {
        for (const part of parts) {
            if (part.kind !== kind) continue;
            const [qx, qy, qz, qw] = part.turn;
            LocalToWorld.fromTRSAt(matrix, START, part.x, part.y, part.z, qx, qy, qz, qw, UNIT_SCALE, UNIT_SCALE, UNIT_SCALE);
            if (kind === "sphere") snapshot.addSphere(part.owner, matrix, START, part.halfX);
            else if (kind === "aabb") snapshot.addAabb(part.owner, matrix, START, part.halfX, part.halfY, part.halfZ);
            else if (kind === "box") snapshot.addBox(part.owner, matrix, START, part.halfX, part.halfY, part.halfZ);
            else {
                const index = snapshot.addPart(part.owner);
                setCapsuleFromMatrix(snapshot.parts, index, matrix, START, part.halfX, part.halfY);
                if (ignoreZ) dropCapsuleZ(snapshot.parts, index);
                snapshot.includePart(index);
            }
        }
    }
    snapshot.finishGather();
    snapshot.updateBroadphase();
}

function snapshotWithTreesFrom(minParts: number): OwnerSnapshot {
    const snapshot = new OwnerSnapshot();
    installPartTrees(snapshot).minParts = minParts;
    return snapshot;
}

function pairsOf(snapshot: OwnerSnapshot): number[] {
    const list = new PairList();
    snapshot.overlappingPairsInto(list);
    return Array.from({length: list.pairCount}, (_, k) => [list.pairA[k], list.pairB[k]]).flat();
}

function touchingOf(snapshot: OwnerSnapshot, slot: number): number[] {
    const hits = new Int32Array(snapshot.slots.capacity), found = snapshot.ownersOverlappingOwner(slot, NO_CANDIDATE_FILTER, hits);
    return Array.from(hits.subarray(0, found));
}

function queryHitsOf(snapshot: OwnerSnapshot, query: ShapeRecords): number[] {
    const b = query.bounds, found = snapshot.ownersOverlapping(query, QUERY, b[0], b[1], b[2], b[3], b[4], b[5]);
    return Array.from(snapshot.hits.subarray(0, found));
}

function unitQuaternion(random: Mulberry32Random): number[] {
    const q = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() - 0.5], length = Math.hypot(q[0], q[1], q[2], q[3]);
    return q.map(value => value / length);
}

class CompoundField {
    public readonly parts: Part[] = [];
    private readonly random: Mulberry32Random;
    private nextOwner = 1;

    public constructor(seed: number, owners: number) {
        this.random = new Mulberry32Random(seed);
        for (let k = 0; k < owners; k++) this.spawnOwner();
    }

    public step(): void {
        for (const part of this.parts) {
            part.x = Math.fround(part.x + this.between(-JITTER_UNITS, JITTER_UNITS));
            part.y = Math.fround(part.y + this.between(-JITTER_UNITS, JITTER_UNITS));
            part.z = Math.fround(part.z + this.between(-JITTER_UNITS, JITTER_UNITS));
        }
        for (const owner of this.owners()) {
            const own = this.parts.filter(part => part.owner === owner);
            if (this.random.next() < ADD_SHARE) this.parts.push(this.partNear(owner, own[0].x, own[0].y, own[0].z, SHORT_REACH_UNITS));
            if (own.length > 1 && this.random.next() < REMOVE_SHARE) this.parts.splice(this.parts.indexOf(own[Math.floor(this.random.next() * own.length)]), 1);
        }
        for (const part of this.parts) if (this.random.next() < REPARENT_SHARE) part.owner = this.anyOwner();
        for (const owner of this.owners()) if (this.random.next() < DESPAWN_SHARE) this.removeOwner(owner);
        if (this.random.next() < SPAWN_SHARE * FIELD_OWNERS) this.spawnOwner();
    }

    public randomQuery(): ShapeRecords {
        const query = new ShapeRecords(ONE_QUERY), kind = Math.floor(this.random.next() * QUERY_KINDS);
        const x = this.between(0, FIELD_UNITS), y = this.between(0, FIELD_UNITS), z = this.between(0, DEPTH_UNITS);
        const hx = this.between(MIN_HALF_UNITS, MAX_QUERY_HALF_UNITS), hy = this.between(MIN_HALF_UNITS, MAX_QUERY_HALF_UNITS), hz = this.between(MIN_HALF_UNITS, MAX_QUERY_HALF_UNITS);
        if (kind === SPHERE_QUERY) query.setSphere(QUERY, x, y, z, hx);
        else if (kind === AABB_QUERY) query.setAabb(QUERY, x - hx, y - hy, z - hz, x + hx, y + hy, z + hz);
        else {
            const [qx, qy, qz, qw] = unitQuaternion(this.random);
            query.setRotatedBox(QUERY, Vec.alloc3(x, y, z), Vec.alloc3(hx, hy, hz), Vec.alloc4(qx, qy, qz, qw));
        }
        return query;
    }

    public between(min: number, max: number): number {
        return min + this.random.next() * (max - min);
    }

    private owners(): Entity[] {
        return [...new Set(this.parts.map(part => part.owner))];
    }

    private anyOwner(): Entity {
        const owners = this.owners();
        return owners[Math.floor(this.random.next() * owners.length)];
    }

    private removeOwner(owner: Entity): void {
        for (let k = this.parts.length - 1; k >= 0; k--) if (this.parts[k].owner === owner) this.parts.splice(k, 1);
    }

    private spawnOwner(): void {
        const owner = ownerAt(this.nextOwner++), roll = this.random.next();
        const count = roll < SINGLE_SHARE ? 1 : roll < SINGLE_SHARE + LONG_SHARE ? 2 + Math.floor(this.random.next() * MAX_LONG_PARTS) : 2 + Math.floor(this.random.next() * MAX_SHORT_PARTS);
        const reach = count > MAX_SHORT_PARTS ? LONG_REACH_UNITS : SHORT_REACH_UNITS;
        const x = this.between(0, FIELD_UNITS), y = this.between(0, FIELD_UNITS), z = this.between(0, DEPTH_UNITS);
        const dx = this.between(-1, 1), dy = this.between(-1, 1), dz = this.between(-1, 1) * DEPTH_UNITS / FIELD_UNITS;
        for (let k = 0; k < count; k++) {
            const t = count === 1 ? 0 : k / (count - 1);
            this.parts.push(this.partNear(owner, x + dx * reach * t, y + dy * reach * t, z + dz * reach * t, SHORT_REACH_UNITS / 2));
        }
    }

    private partNear(owner: Entity, x: number, y: number, z: number, spread: number): Part {
        const kind = KINDS[Math.floor(this.random.next() * KINDS.length)];
        return {
            owner, kind,
            x: Math.fround(x + this.between(-spread, spread)), y: Math.fround(y + this.between(-spread, spread)), z: Math.fround(z + this.between(-spread, spread)),
            turn: kind !== "aabb" && this.random.next() < TURNED_SHARE ? unitQuaternion(this.random) : NO_TURN,
            halfX: this.between(MIN_HALF_UNITS, MAX_HALF_UNITS), halfY: this.between(MIN_HALF_UNITS, MAX_HALF_UNITS), halfZ: this.between(MIN_HALF_UNITS, MAX_HALF_UNITS),
        };
    }
}

function rowOfSpheres(owner: Entity, count: number, spacing: number = ROW_SPACING_UNITS, shiftX: number = 0): Part[] {
    return Array.from({length: count}, (_, k): Part => ({owner, kind: "sphere", x: k * spacing + shiftX, y: 0, z: 0, turn: NO_TURN, halfX: SPHERE_UNITS, halfY: SPHERE_UNITS, halfZ: SPHERE_UNITS}));
}

function compareAcrossTicks(ignoreZ: boolean): void {
    const field = new CompoundField(FIELD_SEED, FIELD_OWNERS), linear = new OwnerSnapshot(), trees = snapshotWithTreesFrom(TREES_FROM_PARTS);
    let pairs = 0, queryHits = 0, treeOwners = 0;
    for (let tick = 0; tick < FIELD_TICKS; tick++) {
        field.step();
        gather(linear, field.parts, ignoreZ);
        gather(trees, field.parts, ignoreZ);
        expect(linear.partTrees).toBeUndefined();
        treeOwners += trees.partTrees!.treeOwnerCount;
        const expectedPairs = pairsOf(linear);
        expect(pairsOf(trees)).toEqual(expectedPairs);
        pairs += expectedPairs.length;
        for (let slot = 0; slot < linear.slots.slotEnd; slot++) {
            if (!linear.slots.isLive(slot)) continue;
            expect(touchingOf(trees, slot)).toEqual(touchingOf(linear, slot));
        }
        for (let q = 0; q < QUERIES_PER_TICK; q++) {
            const query = field.randomQuery(), expectedHits = queryHitsOf(linear, query);
            expect(queryHitsOf(trees, query)).toEqual(expectedHits);
            queryHits += expectedHits.length;
        }
    }
    expect(treeOwners).toBeGreaterThan(FIELD_TICKS);
    expect(pairs).toBeGreaterThan(MIN_PAIRS);
    expect(queryHits).toBeGreaterThan(MIN_QUERY_HITS);
}

interface Body {
    readonly owner: Entity;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly vx: number;
    readonly vy: number;
    readonly vz: number;
}

function solverScene(random: Mulberry32Random): {parts: Part[], bodies: Body[]} {
    const between = (min: number, max: number) => min + random.next() * (max - min), parts: Part[] = [], bodies: Body[] = [];
    for (let k = 0; k < FLOOR_TILES; k++) {
        parts.push({owner: FLOOR, kind: "aabb", x: k * 2 * TILE_HALF_UNITS, y: -FLOOR_HALF_THICKNESS_UNITS, z: 0, turn: NO_TURN,
            halfX: TILE_HALF_UNITS, halfY: FLOOR_HALF_THICKNESS_UNITS, halfZ: FLOOR_HALF_DEPTH_UNITS});
    }
    for (let b = 0; b < DYNAMIC_OWNERS; b++) {
        const owner = ownerAt(b + 2), count = 1 + Math.floor(random.next() * MAX_DYNAMIC_PARTS);
        const x = between(0, FLOOR_TILES * 2 * TILE_HALF_UNITS), z = between(-FLOOR_HALF_DEPTH_UNITS / 2, FLOOR_HALF_DEPTH_UNITS / 2);
        for (let k = 0; k < count; k++) {
            const kind = KINDS[Math.floor(random.next() * KINDS.length)], half = between(MIN_HALF_UNITS, MAX_HALF_UNITS / 2);
            const lowestY = kind === "capsule" ? 2 * half : half;
            parts.push({owner, kind, x: Math.fround(x + between(-PART_SPREAD_UNITS, PART_SPREAD_UNITS)), y: Math.fround(lowestY - SINK_UNITS + between(0, MAX_LIFT_UNITS)),
                z: Math.fround(z + between(-PART_SPREAD_UNITS / 2, PART_SPREAD_UNITS / 2)),
                turn: kind === "box" && random.next() < TURNED_SHARE ? unitQuaternion(random) : NO_TURN, halfX: half, halfY: half, halfZ: half});
        }
        bodies.push({owner, x, y: 1, z, vx: between(-MAX_SPEED_UNITS_PER_SECOND, MAX_SPEED_UNITS_PER_SECOND),
            vy: -MAX_SPEED_UNITS_PER_SECOND, vz: between(-MAX_SPEED_UNITS_PER_SECOND, MAX_SPEED_UNITS_PER_SECOND)});
    }
    return {parts, bodies};
}

function solveTick(snapshot: OwnerSnapshot, solver: ContactSolver, bodies: readonly Body[], settings: PhysicsSettings): void {
    solver.beginTick(snapshot);
    for (const body of bodies) {
        const slot = snapshot.slots.slotOf(body.owner);
        solver.bodies.setOrigin(slot, body.x, body.y, snapshot.ignoreZ ? 0 : body.z);
        solver.bodies.setVelocity(slot, body.vx, body.vy, body.vz);
        solver.bodies.makeDynamic(slot, 1 / UNIT_MASS);
        solver.bodies.writeCentreAndInverseInertiaOfParts(snapshot.parts, snapshot.slots, slot, UNIT_MASS, snapshot.ignoreZ);
    }
    solver.findContacts();
    solver.solve(settings, STEP_SECONDS);
}

function contactsOf(solver: ContactSolver): number[][] {
    const contacts = solver.contacts, manifolds = contacts.manifolds;
    return Array.from({length: contacts.count}, (_, m) => {
        const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m], points: number[] = [];
        for (let p = first; p < end; p++) points.push(manifolds.pointX[p], manifolds.pointY[p], manifolds.pointZ[p], manifolds.depth[p], manifolds.feature[p], contacts.normalImpulse[p]);
        return [contacts.bodyA[m], contacts.bodyB[m], contacts.partA[m], contacts.partB[m], manifolds.normalX[m], manifolds.normalY[m], manifolds.normalZ[m], ...points];
    });
}

function velocitiesOf(solver: ContactSolver): number[] {
    const bodies = solver.bodies;
    return Array.from({length: bodies.slotEnd}, (_, slot) => [bodies.velocityX[slot], bodies.velocityY[slot], bodies.velocityZ[slot],
        bodies.angularX[slot], bodies.angularY[slot], bodies.angularZ[slot]]).flat();
}

function compareSolverAcrossTicks(ignoreZ: boolean): void {
    const random = new Mulberry32Random(SOLVER_SEED), {parts, bodies} = solverScene(random), settings = new PhysicsSettings();
    const linear = new OwnerSnapshot(), trees = snapshotWithTreesFrom(TREES_FROM_PARTS);
    const linearSolver = new ContactSolver(), treeSolver = new ContactSolver();
    let manifolds = 0, floorPartsBeyondThreshold = 0;
    for (let tick = 0; tick < SOLVER_TICKS; tick++) {
        for (const part of parts) if (part.owner !== FLOOR) part.y = Math.fround(part.y - SINK_UNITS);
        gather(linear, parts, ignoreZ);
        gather(trees, parts, ignoreZ);
        solveTick(linear, linearSolver, bodies, settings);
        solveTick(trees, treeSolver, bodies, settings);
        const expected = contactsOf(linearSolver);
        expect(contactsOf(treeSolver)).toEqual(expected);
        expect(velocitiesOf(treeSolver)).toEqual(velocitiesOf(linearSolver));
        manifolds += expected.length;
        floorPartsBeyondThreshold += expected.filter(([, bodyB, , partB]) => bodyB === linear.slots.slotOf(FLOOR) && partB >= TREES_FROM_PARTS).length;
    }
    expect(manifolds).toBeGreaterThan(SOLVER_TICKS);
    expect(floorPartsBeyondThreshold).toBeGreaterThan(0);
}

describe("OwnerPartTrees", () => {
    test("a tree is built only for owners with at least minParts parts", () => {
        const snapshot = snapshotWithTreesFrom(PART_TREE_MIN_PARTS);
        const parts = THRESHOLD_COUNTS.flatMap((count, k) => rowOfSpheres(ownerAt(k + 1), count).map(part => ({...part, y: k * FIELD_UNITS})));
        gather(snapshot, parts, KEEP_Z);
        const trees = snapshot.partTrees!, slotOf = (k: number) => snapshot.slots.slotOf(ownerAt(k + 1));
        expect(THRESHOLD_COUNTS.map((_, k) => trees.isTreeOwner(slotOf(k)))).toEqual(THRESHOLD_COUNTS.map(count => count >= PART_TREE_MIN_PARTS));
        expect(trees.treeOwnerCount).toBe(THRESHOLD_COUNTS.filter(count => count >= PART_TREE_MIN_PARTS).length);
        trees.minParts = Math.max(...THRESHOLD_COUNTS) + 1;
        gather(snapshot, parts, KEEP_Z);
        expect(trees.hasTrees).toBe(false);
        expect(THRESHOLD_COUNTS.map((_, k) => trees.isTreeOwner(slotOf(k)))).toEqual(THRESHOLD_COUNTS.map(() => false));
    });

    test("single-part owners and small compounds build nothing", () => {
        const snapshot = new OwnerSnapshot(), trees = installPartTrees(snapshot);
        gather(snapshot, THRESHOLD_COUNTS.flatMap((count, k) => rowOfSpheres(ownerAt(k + 1), Math.min(count, PART_TREE_MIN_PARTS - 1)).map(part => ({...part, y: k * FIELD_UNITS}))), KEEP_Z);
        expect(trees.hasTrees).toBe(false);
        expect(trees.rebuilds).toBe(0);
    });

    test("a tree refits while its owner keeps its part count and rebuilds when the count changes or the refit grows loose", () => {
        const snapshot = snapshotWithTreesFrom(TREES_FROM_PARTS), owner = ownerAt(1), trees = snapshot.partTrees!;
        const near = (x: number): number => {
            const query = new ShapeRecords(ONE_QUERY);
            query.setSphere(QUERY, x, 0, 0, SMALL_STEP_UNITS);
            return queryHitsOf(snapshot, query).length;
        };
        gather(snapshot, rowOfSpheres(owner, SPHERE_COUNT), KEEP_Z);
        expect(trees.rebuilds).toBe(1);
        gather(snapshot, rowOfSpheres(owner, SPHERE_COUNT), KEEP_Z);
        gather(snapshot, rowOfSpheres(owner, SPHERE_COUNT, ROW_SPACING_UNITS, SMALL_STEP_UNITS), KEEP_Z);
        expect(trees.rebuilds).toBe(1);
        expect(near(SMALL_STEP_UNITS + ROW_SPACING_UNITS * (SPHERE_COUNT - 1))).toBe(1);
        gather(snapshot, rowOfSpheres(owner, SPHERE_COUNT + 1), KEEP_Z);
        expect(trees.rebuilds).toBe(2);
        expect(near(ROW_SPACING_UNITS * SPHERE_COUNT)).toBe(1);
        gather(snapshot, rowOfSpheres(owner, SPHERE_COUNT + 1, ROW_SPACING_UNITS * SPREAD_FACTOR), KEEP_Z);
        expect(trees.rebuilds).toBe(3);
        expect(near(ROW_SPACING_UNITS * SPREAD_FACTOR * SPHERE_COUNT)).toBe(1);
        expect(near(ROW_SPACING_UNITS * SPHERE_COUNT)).toBe(0);
        gather(snapshot, rowOfSpheres(owner, TREES_FROM_PARTS - 1), KEEP_Z);
        expect(trees.hasTrees).toBe(false);
        gather(snapshot, rowOfSpheres(owner, SPHERE_COUNT), KEEP_Z);
        expect(near(ROW_SPACING_UNITS * (SPHERE_COUNT - 1))).toBe(1);
    });

    test("a slot reused by another compound with the same part count is refitted to the newcomer's parts", () => {
        const snapshot = snapshotWithTreesFrom(TREES_FROM_PARTS), first = ownerAt(1), second = ownerAt(2), far = FIELD_UNITS * SPREAD_FACTOR;
        gather(snapshot, rowOfSpheres(first, SPHERE_COUNT), KEEP_Z);
        const slot = snapshot.slots.slotOf(first);
        gather(snapshot, [], KEEP_Z);
        gather(snapshot, rowOfSpheres(second, SPHERE_COUNT, ROW_SPACING_UNITS, far), KEEP_Z);
        expect(snapshot.slots.slotOf(second)).toBe(slot);
        const query = new ShapeRecords(ONE_QUERY);
        query.setSphere(QUERY, far + ROW_SPACING_UNITS * (SPHERE_COUNT - 1), 0, 0, SMALL_STEP_UNITS);
        expect(queryHitsOf(snapshot, query)).toEqual([slot]);
        query.setSphere(QUERY, 0, 0, 0, SMALL_STEP_UNITS);
        expect(queryHitsOf(snapshot, query)).toEqual([]);
    });

    test("pairs, owner overlaps and shape queries match the linear path while compounds move, grow, shrink, swap parts and despawn", () => {
        compareAcrossTicks(KEEP_Z);
    });

    test("the same holds with ignoreZ", () => {
        compareAcrossTicks(IGNORE_Z);
    });

    test("solver manifolds keep their order, keys, points and impulses against the linear path", () => {
        compareSolverAcrossTicks(KEEP_Z);
    });

    test("the same holds for the solver with ignoreZ", () => {
        compareSolverAcrossTicks(IGNORE_Z);
    });

    test("minParts below one is rejected at the next update", () => {
        const snapshot = snapshotWithTreesFrom(0);
        expect(() => gather(snapshot, rowOfSpheres(ownerAt(1), SPHERE_COUNT), KEEP_Z)).toThrow("minParts");
    });
});
