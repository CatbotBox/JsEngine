import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {collidePartsInto} from "../contacts/collideParts";
import {MAX_MANIFOLD_POINT_PAIRS, MAX_MANIFOLD_POINTS, NO_MANIFOLD} from "../contacts/contactManifolds";
import type {OwnerPartTrees} from "../ownerPartTrees";
import type {OwnerSnapshot} from "../ownerSnapshot";
import type {PhysicsSettings} from "../physicsSettings";
import {aabbOverlapsAabb} from "../shapes/aabb";
import {INERTIA_STRIDE, INERTIA_XX, INERTIA_XY, INERTIA_XZ, INERTIA_YX, INERTIA_YY, INERTIA_YZ, INERTIA_ZX, INERTIA_ZY, INERTIA_ZZ} from "./bodyInertia";
import {BodySleep} from "./bodySleep";
import {SolverBodies} from "./solverBodies";
import {SolverContacts} from "./solverContacts";
import {sortAscending} from "./sortAscending";

export const CONTACT_CORRECTION_FRACTION_PER_TICK = 0.2;

const NO_VERSION = -1;
const NO_DEPTH = 0;
const NO_BIAS = 0;
const NO_IMPULSE = 0;
const NO_MASS = 0;
const FLAT = 0;
const SINGLE_PART = 1;
const GROWTH_FACTOR = 2;
const INITIAL_CANDIDATE_CAPACITY = 64;
const INITIAL_POINT_CAPACITY = 256;
const INITIAL_MANIFOLD_CAPACITY = 64;
const INITIAL_LATE_PASS_CAPACITY = 64;
const BEFORE_PASSES = -1;
const MISSING_SNAPSHOT = "ContactSolver: call beginTick(snapshot) before finding or solving contacts";
const INVERSE_SQRT_THREE = 0.5773502691896257;
const XY_TANGENT_MIN_ABS_NORMAL_X = INVERSE_SQRT_THREE;

const X = 0, Y = 1, Z = 2;
const ARM_A = 0, ARM_B = 3, TURN_A = 6, TURN_B = 9, MASS = 12, IMPULSE = 13;
const NORMAL = 0, FIRST_TANGENT = 14, SECOND_TANGENT = 28, BIAS = 42;
const POINT_FLOATS = 43;

const FIRST_TANGENT_X = 0, FIRST_TANGENT_Y = 1, FIRST_TANGENT_Z = 2;
const SECOND_TANGENT_X = 3, SECOND_TANGENT_Y = 4, SECOND_TANGENT_Z = 5;
const FRICTION = 6;
const MANIFOLD_FLOATS = 7;

const LEVER_A_X = 0, LEVER_A_Y = 1, LEVER_A_Z = 2, LEVER_B_X = 3, LEVER_B_Y = 4, LEVER_B_Z = 5;
const LEVER_FLOATS = 6;

const MANIFOLD_NORMAL_PASSES = 8;

function writeNormalCouplings(couplings: Float64Array, start: number, rows: Float64Array, first: number, count: number, inverseMassSum: number): void {
    for (let i = 0; i < count; i++) {
        const oi = (first + i) * POINT_FLOATS + NORMAL;
        for (let j = 0; j < count; j++) {
            const oj = (first + j) * POINT_FLOATS + NORMAL;
            couplings[start + i * MAX_MANIFOLD_POINTS + j] = inverseMassSum
                + rows[oi + ARM_A + X] * rows[oj + TURN_A + X] + rows[oi + ARM_A + Y] * rows[oj + TURN_A + Y] + rows[oi + ARM_A + Z] * rows[oj + TURN_A + Z]
                + rows[oi + ARM_B + X] * rows[oj + TURN_B + X] + rows[oi + ARM_B + Y] * rows[oj + TURN_B + Y] + rows[oi + ARM_B + Z] * rows[oj + TURN_B + Z];
        }
    }
}

function writeTangents(rows: Float64Array, o: number, nx: number, ny: number, nz: number, planar: boolean): void {
    let t1x = -ny, t1y = nx, t1z = FLAT, t2x = FLAT, t2y = FLAT, t2z = FLAT;
    if (!planar) {
        if (Math.abs(nx) >= XY_TANGENT_MIN_ABS_NORMAL_X) {
            const length = Math.sqrt(nx * nx + ny * ny);
            t1x = ny / length;
            t1y = -nx / length;
            t1z = FLAT;
        } else {
            const length = Math.sqrt(ny * ny + nz * nz);
            t1x = FLAT;
            t1y = nz / length;
            t1z = -ny / length;
        }
        t2x = ny * t1z - nz * t1y;
        t2y = nz * t1x - nx * t1z;
        t2z = nx * t1y - ny * t1x;
    }
    rows[o + FIRST_TANGENT_X] = t1x;
    rows[o + FIRST_TANGENT_Y] = t1y;
    rows[o + FIRST_TANGENT_Z] = t1z;
    rows[o + SECOND_TANGENT_X] = t2x;
    rows[o + SECOND_TANGENT_Y] = t2y;
    rows[o + SECOND_TANGENT_Z] = t2z;
}

function prepareDirection(rows: Float64Array, o: number, dx: number, dy: number, dz: number, levers: Float64Array,
                          inertia: Float64Array, ia: number, ib: number, inverseMassSum: number): void {
    const rAx = levers[LEVER_A_X], rAy = levers[LEVER_A_Y], rAz = levers[LEVER_A_Z];
    const rBx = levers[LEVER_B_X], rBy = levers[LEVER_B_Y], rBz = levers[LEVER_B_Z];
    const ax = rAy * dz - rAz * dy, ay = rAz * dx - rAx * dz, az = rAx * dy - rAy * dx;
    const bx = rBy * dz - rBz * dy, by = rBz * dx - rBx * dz, bz = rBx * dy - rBy * dx;
    const tax = inertia[ia + INERTIA_XX] * ax + inertia[ia + INERTIA_XY] * ay + inertia[ia + INERTIA_XZ] * az;
    const tay = inertia[ia + INERTIA_YX] * ax + inertia[ia + INERTIA_YY] * ay + inertia[ia + INERTIA_YZ] * az;
    const taz = inertia[ia + INERTIA_ZX] * ax + inertia[ia + INERTIA_ZY] * ay + inertia[ia + INERTIA_ZZ] * az;
    const tbx = inertia[ib + INERTIA_XX] * bx + inertia[ib + INERTIA_XY] * by + inertia[ib + INERTIA_XZ] * bz;
    const tby = inertia[ib + INERTIA_YX] * bx + inertia[ib + INERTIA_YY] * by + inertia[ib + INERTIA_YZ] * bz;
    const tbz = inertia[ib + INERTIA_ZX] * bx + inertia[ib + INERTIA_ZY] * by + inertia[ib + INERTIA_ZZ] * bz;
    rows[o + ARM_A + X] = ax;
    rows[o + ARM_A + Y] = ay;
    rows[o + ARM_A + Z] = az;
    rows[o + ARM_B + X] = bx;
    rows[o + ARM_B + Y] = by;
    rows[o + ARM_B + Z] = bz;
    rows[o + TURN_A + X] = tax;
    rows[o + TURN_A + Y] = tay;
    rows[o + TURN_A + Z] = taz;
    rows[o + TURN_B + X] = tbx;
    rows[o + TURN_B + Y] = tby;
    rows[o + TURN_B + Z] = tbz;
    const stiffness = inverseMassSum + ax * tax + ay * tay + az * taz + bx * tbx + by * tby + bz * tbz;
    rows[o + MASS] = stiffness > NO_MASS ? 1 / stiffness : NO_MASS;
}

function velocityAlong(bodies: SolverBodies, rows: Float64Array, o: number, a: number, b: number, dx: number, dy: number, dz: number): number {
    const linear = (bodies.velocityX[b] - bodies.velocityX[a]) * dx + (bodies.velocityY[b] - bodies.velocityY[a]) * dy
        + (bodies.velocityZ[b] - bodies.velocityZ[a]) * dz;
    const turnB = bodies.angularX[b] * rows[o + ARM_B + X] + bodies.angularY[b] * rows[o + ARM_B + Y] + bodies.angularZ[b] * rows[o + ARM_B + Z];
    const turnA = bodies.angularX[a] * rows[o + ARM_A + X] + bodies.angularY[a] * rows[o + ARM_A + Y] + bodies.angularZ[a] * rows[o + ARM_A + Z];
    return linear + turnB - turnA;
}

function pushAlong(bodies: SolverBodies, rows: Float64Array, o: number, a: number, b: number, bodyBMoves: boolean,
                   impulse: number, dx: number, dy: number, dz: number): void {
    const linearA = bodies.inverseMass[a] * impulse;
    bodies.velocityX[a] -= linearA * dx;
    bodies.velocityY[a] -= linearA * dy;
    bodies.velocityZ[a] -= linearA * dz;
    bodies.angularX[a] -= impulse * rows[o + TURN_A + X];
    bodies.angularY[a] -= impulse * rows[o + TURN_A + Y];
    bodies.angularZ[a] -= impulse * rows[o + TURN_A + Z];
    if (!bodyBMoves) return;
    const linearB = bodies.inverseMass[b] * impulse;
    bodies.velocityX[b] += linearB * dx;
    bodies.velocityY[b] += linearB * dy;
    bodies.velocityZ[b] += linearB * dz;
    bodies.angularX[b] += impulse * rows[o + TURN_B + X];
    bodies.angularY[b] += impulse * rows[o + TURN_B + Y];
    bodies.angularZ[b] += impulse * rows[o + TURN_B + Z];
}

export class ContactSolver {
    public readonly bodies = new SolverBodies();
    public readonly sleep = new BodySleep(this.bodies);
    private current = new SolverContacts();
    private previous = new SolverContacts();
    private snapshotOrUndefined: OwnerSnapshot | undefined;
    private collectedVersion = NO_VERSION;
    private planar = false;
    private readonly levers = new Float64Array(LEVER_FLOATS);
    private candidates: Int32Array = new Int32Array(INITIAL_CANDIDATE_CAPACITY);
    private pointRows: Float64Array = new Float64Array(INITIAL_POINT_CAPACITY * POINT_FLOATS);
    private manifoldRows: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY * MANIFOLD_FLOATS);
    private couplingRows: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY * MAX_MANIFOLD_POINT_PAIRS);
    private readonly normalSpeeds = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly startImpulses = new Float64Array(MAX_MANIFOLD_POINTS);
    private latePasses: Int32Array = new Int32Array(INITIAL_LATE_PASS_CAPACITY);
    private latePassCount = 0;
    private passPosition = BEFORE_PASSES;

    public get contacts(): SolverContacts {
        return this.current;
    }

    public beginTick(snapshot: OwnerSnapshot): void {
        this.snapshotOrUndefined = snapshot;
        this.planar = snapshot.ignoreZ;
        this.bodies.reset(snapshot.slots.slotEnd);
        this.sleep.beginTick(snapshot);
    }

    public findContacts(): void {
        const snapshot = this.requireSnapshot(), finished = this.previous;
        this.previous = this.current;
        this.current = finished;
        this.current.clear();
        if (snapshot.version !== this.collectedVersion + 1) this.previous.clear();
        this.collectedVersion = snapshot.version;
        const bodies = this.bodies;
        if (bodies.sleepingCount > 0) this.wakeSleepersTouchingChangedNonDynamics(snapshot);
        for (let slot = 0; slot < bodies.slotEnd; slot++) {
            if (!bodies.isPassDue(slot)) continue;
            this.passPosition = slot;
            this.collectOwnerContacts(snapshot, slot);
        }
        this.passPosition = bodies.slotEnd;
        for (let k = 0; k < this.latePassCount; k++) if (bodies.isPassDue(this.latePasses[k])) this.collectOwnerContacts(snapshot, this.latePasses[k]);
        this.latePassCount = 0;
        this.passPosition = BEFORE_PASSES;
        this.current.warmStartFrom(this.previous);
    }

    public solve(settings: PhysicsSettings, stepSeconds: number): void {
        this.requireSnapshot();
        this.ensureRowCapacity();
        this.prepare(settings, stepSeconds);
        this.warmStart();
        for (let k = 0; k < settings.solverIterations; k++) this.iterate();
        this.storeImpulses();
    }

    private requireSnapshot(): OwnerSnapshot {
        if (this.snapshotOrUndefined === undefined) throw new Error(MISSING_SNAPSHOT);
        return this.snapshotOrUndefined;
    }

    private sortedCandidatesOf(snapshot: OwnerSnapshot, slot: number): number {
        const bounds = snapshot.slots.bounds, o = slot * AABB_STRIDE, bvh = snapshot.bvh;
        const count = bvh.candidatesInAabb(bounds[o + AABB_MIN_X], bounds[o + AABB_MIN_Y], bounds[o + AABB_MIN_Z],
            bounds[o + AABB_MAX_X], bounds[o + AABB_MAX_Y], bounds[o + AABB_MAX_Z]);
        if (count > this.candidates.length) this.candidates = new Int32Array(Math.max(count, this.candidates.length * GROWTH_FACTOR));
        const candidates = this.candidates, found = bvh.candidates;
        for (let k = 0; k < count; k++) candidates[k] = found[k];
        sortAscending(candidates, count);
        return count;
    }

    private collectOwnerContacts(snapshot: OwnerSnapshot, slot: number): void {
        const bodies = this.bodies, count = this.sortedCandidatesOf(snapshot, slot), candidates = this.candidates;
        bodies.markPassed(slot);
        for (let k = 0; k < count; k++) {
            const other = candidates[k];
            if (other === slot || bodies.isTrigger(other) || bodies.isPassed(other)) continue;
            if (!this.collideOwners(snapshot, slot, other)) continue;
            bodies.markTouching(slot);
            bodies.markTouching(other);
            if (bodies.isSleeping(other)) this.wakeIslandOf(other);
        }
    }

    private wakeSleepersTouchingChangedNonDynamics(snapshot: OwnerSnapshot): void {
        const bodies = this.bodies, planar = this.planar;
        for (let slot = 0; slot < bodies.slotEnd && bodies.sleepingCount > 0; slot++) {
            if (bodies.isDynamic(slot) || bodies.isTrigger(slot)) continue;
            if (!bodies.isNewOrMoved(slot) && !bodies.moves(slot, planar)) continue;
            this.wakeSleepersTouching(snapshot, slot);
        }
    }

    private wakeSleepersTouching(snapshot: OwnerSnapshot, nonDynamic: number): void {
        const bodies = this.bodies, count = this.sortedCandidatesOf(snapshot, nonDynamic), candidates = this.candidates;
        for (let k = 0; k < count; k++) {
            const other = candidates[k];
            if (!bodies.isSleepingSincePreviousTick(other)) continue;
            const touching = this.collideOwners(snapshot, nonDynamic, other);
            this.current.clear();
            if (touching) this.wakeIslandOf(other);
        }
    }

    private wakeIslandOf(slot: number): void {
        const sleep = this.sleep, firstWoken = sleep.wokenCount;
        sleep.wakeIslandOf(slot);
        for (let k = firstWoken; k < sleep.wokenCount; k++) {
            const woken = sleep.wokenSlots[k];
            if (woken < this.passPosition) this.queueLatePass(woken);
        }
    }

    private queueLatePass(slot: number): void {
        if (this.latePassCount === this.latePasses.length) {
            const grown = new Int32Array(this.latePasses.length * GROWTH_FACTOR);
            grown.set(this.latePasses);
            this.latePasses = grown;
        }
        this.latePasses[this.latePassCount++] = slot;
    }

    private collideOwners(snapshot: OwnerSnapshot, a: number, b: number): boolean {
        const trees = snapshot.partTreesInUse, before = this.current.count;
        if (trees !== undefined && (trees.isTreeOwner(a) || trees.isTreeOwner(b))) this.collideTreeOwners(snapshot, trees, a, b);
        else this.collidePartLists(snapshot, a, b);
        return this.current.count > before;
    }

    private collideTreeOwners(snapshot: OwnerSnapshot, trees: OwnerPartTrees, a: number, b: number): void {
        const parts = snapshot.parts, slots = snapshot.slots, byOwner = parts.byOwner, partBounds = parts.bounds;
        const firstA = slots.firstPart[a], firstB = slots.firstPart[b], countB = slots.partCount[b];
        const checkUnionOfB = countB > SINGLE_PART, unionOfB = b * AABB_STRIDE, treeOfA = trees.isTreeOwner(a), treeOfB = trees.isTreeOwner(b);
        const outer = trees.outerOrdinals, inner = trees.innerOrdinals;
        const candidatesOfA = treeOfA ? trees.ordinalsInAabb(a, slots.bounds, unionOfB, outer) : slots.partCount[a];
        if (treeOfA) sortAscending(outer, candidatesOfA);
        for (let k = 0; k < candidatesOfA; k++) {
            const ordinalA = treeOfA ? outer[k] : k, partA = byOwner[firstA + ordinalA], boundsA = partA * AABB_STRIDE;
            if (checkUnionOfB && !aabbOverlapsAabb(partBounds, boundsA, slots.bounds, unionOfB)) continue;
            if (!treeOfB) {
                for (let ordinalB = 0; ordinalB < countB; ordinalB++) this.collideParts(snapshot, a, b, ordinalA, partA, ordinalB, byOwner[firstB + ordinalB]);
                continue;
            }
            const found = trees.ordinalsInAabb(b, partBounds, boundsA, inner);
            sortAscending(inner, found);
            for (let j = 0; j < found; j++) this.collideParts(snapshot, a, b, ordinalA, partA, inner[j], byOwner[firstB + inner[j]]);
        }
    }

    private collideParts(snapshot: OwnerSnapshot, a: number, b: number, ordinalA: number, partA: number, ordinalB: number, partB: number): void {
        const parts = snapshot.parts;
        if (!aabbOverlapsAabb(parts.bounds, partA * AABB_STRIDE, parts.bounds, partB * AABB_STRIDE)) return;
        const contacts = this.current, manifold = collidePartsInto(contacts.manifolds, parts, partA, parts, partB, this.planar);
        if (manifold === NO_MANIFOLD) return;
        contacts.keyManifold(manifold, a, b, ordinalA, ordinalB);
    }

    private collidePartLists(snapshot: OwnerSnapshot, a: number, b: number): void {
        const parts = snapshot.parts, slots = snapshot.slots, byOwner = parts.byOwner, partBounds = parts.bounds;
        const firstA = slots.firstPart[a], countA = slots.partCount[a], firstB = slots.firstPart[b], countB = slots.partCount[b];
        const checkUnionOfB = countB > SINGLE_PART, unionOfB = b * AABB_STRIDE;
        const contacts = this.current, manifolds = contacts.manifolds;
        for (let ordinalA = 0; ordinalA < countA; ordinalA++) {
            const partA = byOwner[firstA + ordinalA], boundsA = partA * AABB_STRIDE;
            if (checkUnionOfB && !aabbOverlapsAabb(partBounds, boundsA, slots.bounds, unionOfB)) continue;
            for (let ordinalB = 0; ordinalB < countB; ordinalB++) {
                const partB = byOwner[firstB + ordinalB];
                if (!aabbOverlapsAabb(partBounds, boundsA, partBounds, partB * AABB_STRIDE)) continue;
                const manifold = collidePartsInto(manifolds, parts, partA, parts, partB, this.planar);
                if (manifold === NO_MANIFOLD) continue;
                contacts.keyManifold(manifold, a, b, ordinalA, ordinalB);
            }
        }
    }

    private ensureRowCapacity(): void {
        const manifolds = this.current.manifolds;
        const pointFloats = manifolds.pointTotal * POINT_FLOATS, manifoldFloats = manifolds.count * MANIFOLD_FLOATS;
        if (pointFloats > this.pointRows.length) this.pointRows = new Float64Array(Math.max(pointFloats, this.pointRows.length * GROWTH_FACTOR));
        if (manifoldFloats > this.manifoldRows.length) this.manifoldRows = new Float64Array(Math.max(manifoldFloats, this.manifoldRows.length * GROWTH_FACTOR));
        const couplingFloats = manifolds.count * MAX_MANIFOLD_POINT_PAIRS;
        if (couplingFloats > this.couplingRows.length) this.couplingRows = new Float64Array(Math.max(couplingFloats, this.couplingRows.length * GROWTH_FACTOR));
    }

    private prepare(settings: PhysicsSettings, stepSeconds: number): void {
        const contacts = this.current, manifolds = contacts.manifolds, bodies = this.bodies, rows = this.pointRows, manifoldRows = this.manifoldRows;
        const inertia = bodies.inverseInertia, planar = this.planar, levers = this.levers;
        const slop = settings.contactSlopUnits, maxPush = settings.maxContactPushUnitsPerSecond, threshold = settings.restitutionThresholdUnitsPerSecond;
        const correctionPerSecond = CONTACT_CORRECTION_FRACTION_PER_TICK / stepSeconds;
        for (let m = 0; m < manifolds.count; m++) {
            const a = contacts.bodyA[m], b = contacts.bodyB[m], mo = m * MANIFOLD_FLOATS;
            const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
            writeTangents(manifoldRows, mo, nx, ny, nz, planar);
            manifoldRows[mo + FRICTION] = Math.sqrt(bodies.friction[a] * bodies.friction[b]);
            const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
            const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
            const bounce = Math.max(bodies.restitution[a], bodies.restitution[b]);
            const inverseMassSum = bodies.inverseMass[a] + bodies.inverseMass[b];
            const ia = a * INERTIA_STRIDE, ib = b * INERTIA_STRIDE;
            const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
            for (let p = first; p < end; p++) {
                const o = p * POINT_FLOATS, px = manifolds.pointX[p], py = manifolds.pointY[p], pz = manifolds.pointZ[p];
                levers[LEVER_A_X] = px - bodies.originX[a];
                levers[LEVER_A_Y] = py - bodies.originY[a];
                levers[LEVER_A_Z] = pz - bodies.originZ[a];
                levers[LEVER_B_X] = px - bodies.originX[b];
                levers[LEVER_B_Y] = py - bodies.originY[b];
                levers[LEVER_B_Z] = pz - bodies.originZ[b];
                prepareDirection(rows, o + NORMAL, nx, ny, nz, levers, inertia, ia, ib, inverseMassSum);
                prepareDirection(rows, o + FIRST_TANGENT, t1x, t1y, t1z, levers, inertia, ia, ib, inverseMassSum);
                if (!planar) prepareDirection(rows, o + SECOND_TANGENT, t2x, t2y, t2z, levers, inertia, ia, ib, inverseMassSum);
                const approach = velocityAlong(bodies, rows, o + NORMAL, a, b, nx, ny, nz);
                const push = Math.min(correctionPerSecond * Math.max(manifolds.depth[p] - slop, NO_DEPTH), maxPush);
                const rebound = approach < -threshold ? -bounce * approach : NO_BIAS;
                rows[o + BIAS] = Math.max(push, rebound);
                const fx = contacts.frictionX[p], fy = contacts.frictionY[p], fz = contacts.frictionZ[p];
                rows[o + NORMAL + IMPULSE] = contacts.normalImpulse[p];
                rows[o + FIRST_TANGENT + IMPULSE] = fx * t1x + fy * t1y + fz * t1z;
                rows[o + SECOND_TANGENT + IMPULSE] = planar ? NO_IMPULSE : fx * t2x + fy * t2y + fz * t2z;
            }
            writeNormalCouplings(this.couplingRows, m * MAX_MANIFOLD_POINT_PAIRS, rows, first, end - first, inverseMassSum);
        }
    }

    private warmStart(): void {
        const contacts = this.current, manifolds = contacts.manifolds, bodies = this.bodies, rows = this.pointRows, manifoldRows = this.manifoldRows;
        const planar = this.planar;
        for (let m = 0; m < manifolds.count; m++) {
            const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBMoves = bodies.isDynamic(b), mo = m * MANIFOLD_FLOATS;
            const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
            const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
            const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
            const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
            for (let p = first; p < end; p++) {
                const o = p * POINT_FLOATS;
                pushAlong(bodies, rows, o + NORMAL, a, b, bodyBMoves, rows[o + NORMAL + IMPULSE], nx, ny, nz);
                pushAlong(bodies, rows, o + FIRST_TANGENT, a, b, bodyBMoves, rows[o + FIRST_TANGENT + IMPULSE], t1x, t1y, t1z);
                if (!planar) pushAlong(bodies, rows, o + SECOND_TANGENT, a, b, bodyBMoves, rows[o + SECOND_TANGENT + IMPULSE], t2x, t2y, t2z);
            }
        }
    }

    private iterate(): void {
        const contacts = this.current, manifolds = contacts.manifolds, bodies = this.bodies, rows = this.pointRows, manifoldRows = this.manifoldRows;
        const planar = this.planar;
        for (let m = 0; m < manifolds.count; m++) {
            const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBMoves = bodies.isDynamic(b), mo = m * MANIFOLD_FLOATS;
            const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
            const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
            const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
            const friction = manifoldRows[mo + FRICTION];
            const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
            for (let p = first; p < end; p++) {
                const o = p * POINT_FLOATS, limit = friction * rows[o + NORMAL + IMPULSE];
                const o1 = o + FIRST_TANGENT, old1 = rows[o1 + IMPULSE];
                let next1 = old1 - velocityAlong(bodies, rows, o1, a, b, t1x, t1y, t1z) * rows[o1 + MASS];
                if (planar) {
                    next1 = Math.max(-limit, Math.min(next1, limit));
                    rows[o1 + IMPULSE] = next1;
                    pushAlong(bodies, rows, o1, a, b, bodyBMoves, next1 - old1, t1x, t1y, t1z);
                    continue;
                }
                const o2 = o + SECOND_TANGENT, old2 = rows[o2 + IMPULSE];
                let next2 = old2 - velocityAlong(bodies, rows, o2, a, b, t2x, t2y, t2z) * rows[o2 + MASS];
                const lengthSquared = next1 * next1 + next2 * next2;
                if (lengthSquared > limit * limit) {
                    const scale = limit / Math.sqrt(lengthSquared);
                    next1 *= scale;
                    next2 *= scale;
                }
                rows[o1 + IMPULSE] = next1;
                rows[o2 + IMPULSE] = next2;
                pushAlong(bodies, rows, o1, a, b, bodyBMoves, next1 - old1, t1x, t1y, t1z);
                pushAlong(bodies, rows, o2, a, b, bodyBMoves, next2 - old2, t2x, t2y, t2z);
            }
            this.solveNormalsTogether(m, a, b, bodyBMoves, nx, ny, nz);
        }
    }

    private solveNormalsTogether(m: number, a: number, b: number, bodyBMoves: boolean, nx: number, ny: number, nz: number): void {
        const manifolds = this.current.manifolds, bodies = this.bodies, rows = this.pointRows, couplings = this.couplingRows;
        const speeds = this.normalSpeeds, startImpulses = this.startImpulses;
        const first = manifolds.firstPoint[m], count = manifolds.pointCount[m], start = m * MAX_MANIFOLD_POINT_PAIRS;
        for (let i = 0; i < count; i++) {
            const o = (first + i) * POINT_FLOATS;
            speeds[i] = velocityAlong(bodies, rows, o + NORMAL, a, b, nx, ny, nz) - rows[o + BIAS];
            startImpulses[i] = rows[o + NORMAL + IMPULSE];
        }
        for (let pass = 0; pass < MANIFOLD_NORMAL_PASSES; pass++) {
            for (let i = 0; i < count; i++) {
                const on = (first + i) * POINT_FLOATS + NORMAL, old = rows[on + IMPULSE];
                const next = Math.max(old - speeds[i] * rows[on + MASS], NO_IMPULSE), change = next - old;
                if (change === NO_IMPULSE) continue;
                rows[on + IMPULSE] = next;
                for (let j = 0; j < count; j++) speeds[j] += couplings[start + j * MAX_MANIFOLD_POINTS + i] * change;
            }
        }
        for (let i = 0; i < count; i++) {
            const on = (first + i) * POINT_FLOATS + NORMAL;
            pushAlong(bodies, rows, on, a, b, bodyBMoves, rows[on + IMPULSE] - startImpulses[i], nx, ny, nz);
        }
    }

    private storeImpulses(): void {
        const contacts = this.current, manifolds = contacts.manifolds, rows = this.pointRows, manifoldRows = this.manifoldRows;
        for (let m = 0; m < manifolds.count; m++) {
            const mo = m * MANIFOLD_FLOATS;
            const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
            const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
            const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
            for (let p = first; p < end; p++) {
                const o = p * POINT_FLOATS, f1 = rows[o + FIRST_TANGENT + IMPULSE], f2 = rows[o + SECOND_TANGENT + IMPULSE];
                contacts.normalImpulse[p] = rows[o + NORMAL + IMPULSE];
                contacts.frictionX[p] = f1 * t1x + f2 * t2x;
                contacts.frictionY[p] = f1 * t1y + f2 * t2y;
                contacts.frictionZ[p] = f1 * t1z + f2 * t2z;
            }
        }
    }
}
