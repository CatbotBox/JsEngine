import {describe, expect, test} from "../../testing/harness";
import type {Entity} from "../../core/entity";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {Vec} from "../../math/types/vec";
import {LocalToWorld} from "../../translation/localToWorld";
import {OwnerSnapshot} from "../ownerSnapshot";
import {PhysicsSettings} from "../physicsSettings";
import {INERTIA_STRIDE, INERTIA_ZZ} from "./bodyInertia";
import {ContactSolver} from "./contactSolver";
import {HALF} from "../../math/units";

type ShapeKind = "box" | "aabb" | "sphere";

interface Shape {
    readonly owner: Entity;
    readonly kind: ShapeKind;
    readonly x: number;
    readonly y: number;
    readonly z?: number;
    readonly half?: number;
    readonly halfZ?: number;
    readonly turnZRadians?: number;
}

const FLOOR = 10 as Entity, CRATE = 11 as Entity, OTHER_CRATE = 12 as Entity, FAR_CRATE = 13 as Entity;
const HALF_UNIT = 0.5, FLOOR_HALF_UNITS = 20, FLOOR_TOP_Y = 0;
const SHALLOW_DEPTH_UNITS = 0.001;
const STEP_SECONDS = 1 / 60;
const UNIT_MASS = 1;
const FALLING_UNITS_PER_SECOND = -1;
const IMPULSE_DIGITS = 4;
const FULL_GRAVITY = 1, NO_DAMPING_PER_SECOND = 0;
const KEEP_Z = false, IGNORE_Z = true;
const WITH_SPIN = true, WITHOUT_SPIN = false;
const UNIT_SCALE = 1;
const MATRIX_START = 0;
const PLANAR_TURN_RADIANS = 0.3;
const OUT_OF_PLANE_UNITS_PER_SECOND = 2, TILT_X_RADIANS_PER_SECOND = 0.3, TILT_Y_RADIANS_PER_SECOND = -0.2, SPIN_Z_RADIANS_PER_SECOND = 0.5;
const KINEMATIC_PUSH_UNITS_PER_SECOND = -2;
const FAR_X = 30;
const BOX_FACE_CORNERS = 4;
const NO_SPIN_RADIANS_PER_SECOND = 1e-9, STOPPED_UNITS_PER_SECOND = 1e-9;

function gather(snapshot: OwnerSnapshot, ignoreZ: boolean, shapes: readonly Shape[]): void {
    snapshot.beginGather(ignoreZ);
    for (const shape of shapes) {
        const matrix = new Float32Array(MAT4_FLOATS), half = shape.half ?? HALF_UNIT, turn = (shape.turnZRadians ?? 0) * HALF;
        LocalToWorld.fromTRSAt(matrix, MATRIX_START, shape.x, shape.y, shape.z ?? 0, 0, 0, Math.sin(turn), Math.cos(turn), UNIT_SCALE, UNIT_SCALE, UNIT_SCALE);
        if (shape.kind === "sphere") snapshot.addSphere(shape.owner, matrix, MATRIX_START, half);
        else if (shape.kind === "aabb") snapshot.addAabb(shape.owner, matrix, MATRIX_START, half, half, shape.halfZ ?? half);
        else snapshot.addBox(shape.owner, matrix, MATRIX_START, half, half, shape.halfZ ?? half);
    }
    snapshot.finishGather();
    snapshot.updateBroadphase();
}

function floorShape(halfZ: number = FLOOR_HALF_UNITS): Shape {
    return {owner: FLOOR, kind: "aabb", x: 0, y: FLOOR_TOP_Y - FLOOR_HALF_UNITS, half: FLOOR_HALF_UNITS, halfZ};
}

function restingCrate(owner: Entity, x: number, depth: number = SHALLOW_DEPTH_UNITS, halfZ: number = HALF_UNIT, turnZRadians: number = 0): Shape {
    return {owner, kind: "box", x, y: FLOOR_TOP_Y + HALF_UNIT - depth, half: HALF_UNIT, halfZ, turnZRadians};
}

function slotOf(snapshot: OwnerSnapshot, owner: Entity): number {
    return snapshot.slots.slotOf(owner);
}

function makeDynamic(solver: ContactSolver, snapshot: OwnerSnapshot, owner: Entity, shape: Shape, spin: boolean): number {
    const slot = slotOf(snapshot, owner), bodies = solver.bodies;
    bodies.setOrigin(slot, shape.x, shape.y, snapshot.ignoreZ ? 0 : shape.z ?? 0);
    bodies.makeDynamic(slot, 1 / UNIT_MASS);
    if (spin) bodies.writeCentreAndInverseInertiaOfParts(snapshot.parts, snapshot.slots, slot, UNIT_MASS, snapshot.ignoreZ);
    return slot;
}

function keysOf(solver: ContactSolver): number[][] {
    const contacts = solver.contacts;
    return Array.from({length: contacts.count}, (_, m) => [contacts.bodyA[m], contacts.bodyB[m], contacts.partA[m], contacts.partB[m]]);
}

function normalImpulsesOf(solver: ContactSolver, manifold: number): number[] {
    const manifolds = solver.contacts.manifolds, first = manifolds.firstPoint[manifold];
    return Array.from(solver.contacts.normalImpulse.subarray(first, first + manifolds.pointCount[manifold]));
}


describe("ContactSolver contact collection", () => {
    test("manifolds are keyed by the dynamic owner first and sorted by (bodyA, bodyB, partA, partB), each dynamic pair once", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver();
        const shapes = [floorShape(), restingCrate(CRATE, 0), restingCrate(OTHER_CRATE, 2 * HALF_UNIT - SHALLOW_DEPTH_UNITS)];
        gather(snapshot, KEEP_Z, shapes);
        solver.beginTick(snapshot);
        const crate = makeDynamic(solver, snapshot, CRATE, shapes[1], WITH_SPIN), other = makeDynamic(solver, snapshot, OTHER_CRATE, shapes[2], WITH_SPIN);
        const floor = slotOf(snapshot, FLOOR);
        solver.findContacts();
        expect(keysOf(solver)).toEqual([[crate, floor, 0, 0], [crate, other, 0, 0], [other, floor, 0, 0]]);
        expect([solver.bodies.isTouching(floor), solver.bodies.isTouching(crate), solver.bodies.isTouching(other)]).toEqual([true, true, true]);
    });

    test("static and kinematic owners collide only with dynamic ones, and trigger owners with nothing", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver();
        const shapes = [floorShape(), restingCrate(CRATE, 0), restingCrate(OTHER_CRATE, 3), restingCrate(FAR_CRATE, 3 + HALF_UNIT)];
        gather(snapshot, KEEP_Z, shapes);
        solver.beginTick(snapshot);
        solver.bodies.setVelocity(slotOf(snapshot, CRATE), 0, KINEMATIC_PUSH_UNITS_PER_SECOND, 0);
        makeDynamic(solver, snapshot, OTHER_CRATE, shapes[2], WITH_SPIN);
        solver.bodies.markTrigger(slotOf(snapshot, OTHER_CRATE));
        makeDynamic(solver, snapshot, FAR_CRATE, shapes[3], WITH_SPIN);
        solver.bodies.markTrigger(slotOf(snapshot, FLOOR));
        solver.findContacts();
        expect(solver.contacts.count).toBe(0);
    });
});

describe("ContactSolver solving", () => {
    test("a falling box reaching the floor inside the slop stops within the tick, with non-negative impulses", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver();
        const shapes = [floorShape(), restingCrate(CRATE, 0)];
        gather(snapshot, KEEP_Z, shapes);
        solver.beginTick(snapshot);
        const crate = makeDynamic(solver, snapshot, CRATE, shapes[1], WITH_SPIN);
        solver.bodies.setVelocity(crate, 0, FALLING_UNITS_PER_SECOND, 0);
        solver.findContacts();
        solver.solve(new PhysicsSettings(), STEP_SECONDS);
        expect(normalImpulsesOf(solver, 0).every(impulse => impulse >= 0)).toBe(true);
        expect(solver.bodies.velocityY[crate]).toBeCloseTo(0, IMPULSE_DIGITS);
    });

    test("a box resting at the slop under gravity stores the normal impulses that carry its weight for one substep", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver(), settings = new PhysicsSettings();
        const shapes = [floorShape(), restingCrate(CRATE, 0, settings.contactSlopUnits)];
        gather(snapshot, KEEP_Z, shapes);
        solver.beginTick(snapshot);
        const crate = makeDynamic(solver, snapshot, CRATE, shapes[1], WITH_SPIN);
        solver.bodies.setMotion(crate, FULL_GRAVITY, NO_DAMPING_PER_SECOND, NO_DAMPING_PER_SECOND);
        solver.findContacts();
        solver.solve(settings, STEP_SECONDS);
        const weightPerSubstep = -Vec.y(settings.gravityUnitsPerSecondSquared) * UNIT_MASS * STEP_SECONDS / settings.solverSubsteps;
        expect(normalImpulsesOf(solver, 0).reduce((sum, impulse) => sum + impulse, 0)).toBeCloseTo(weightPerSubstep, IMPULSE_DIGITS);
        expect(solver.bodies.velocityY[crate]).toBeCloseTo(0, IMPULSE_DIGITS);
    });

    test("a box landing flat on its four corners stops in one tick without picking up spin", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver();
        const shapes = [floorShape(), restingCrate(CRATE, 0)];
        gather(snapshot, KEEP_Z, shapes);
        solver.beginTick(snapshot);
        const crate = makeDynamic(solver, snapshot, CRATE, shapes[1], WITH_SPIN), bodies = solver.bodies;
        bodies.setVelocity(crate, 0, FALLING_UNITS_PER_SECOND, 0);
        solver.findContacts();
        solver.solve(new PhysicsSettings(), STEP_SECONDS);
        expect(solver.contacts.manifolds.pointCount[0]).toBe(BOX_FACE_CORNERS);
        expect(Math.hypot(bodies.angularX[crate], bodies.angularY[crate], bodies.angularZ[crate])).toBeLessThan(NO_SPIN_RADIANS_PER_SECOND);
        expect(Math.abs(bodies.velocityY[crate])).toBeLessThan(STOPPED_UNITS_PER_SECOND);
    });

    test("a kinematic body keeps its velocity and a static one stays still while a dynamic box is pushed between them", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver();
        const shapes = [floorShape(), restingCrate(CRATE, 0), {owner: OTHER_CRATE, kind: "box" as const, x: 0, y: 3 * HALF_UNIT - 2 * SHALLOW_DEPTH_UNITS}];
        gather(snapshot, KEEP_Z, shapes);
        solver.beginTick(snapshot);
        const crate = makeDynamic(solver, snapshot, CRATE, shapes[1], WITH_SPIN), press = slotOf(snapshot, OTHER_CRATE), floor = slotOf(snapshot, FLOOR);
        solver.bodies.setVelocity(press, 0, KINEMATIC_PUSH_UNITS_PER_SECOND, 0);
        solver.findContacts();
        solver.solve(new PhysicsSettings(), STEP_SECONDS);
        const bodies = solver.bodies;
        expect([bodies.velocityX[press], bodies.velocityY[press], bodies.velocityZ[press]]).toEqual([0, KINEMATIC_PUSH_UNITS_PER_SECOND, 0]);
        expect([bodies.velocityX[floor], bodies.velocityY[floor], bodies.velocityZ[floor], bodies.angularX[floor], bodies.angularY[floor], bodies.angularZ[floor]]).toEqual([0, 0, 0, 0, 0, 0]);
        expect(keysOf(solver).map(([a]) => a)).toEqual([crate, crate]);
    });

    test("under ignoreZ the solver changes neither z velocity nor x/y angular velocity, and inverse inertia is zz only", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver();
        const shapes = [floorShape(0), restingCrate(CRATE, 0, SHALLOW_DEPTH_UNITS, 0, PLANAR_TURN_RADIANS)];
        gather(snapshot, IGNORE_Z, shapes);
        solver.beginTick(snapshot);
        const crate = makeDynamic(solver, snapshot, CRATE, shapes[1], WITH_SPIN), bodies = solver.bodies;
        bodies.setVelocity(crate, 1, FALLING_UNITS_PER_SECOND, OUT_OF_PLANE_UNITS_PER_SECOND);
        bodies.setAngularVelocity(crate, TILT_X_RADIANS_PER_SECOND, TILT_Y_RADIANS_PER_SECOND, SPIN_Z_RADIANS_PER_SECOND);
        const inertia = Array.from(bodies.inverseInertia.subarray(crate * INERTIA_STRIDE, (crate + 1) * INERTIA_STRIDE));
        expect(inertia.filter((value, k) => k !== INERTIA_ZZ && value !== 0)).toEqual([]);
        expect(inertia[INERTIA_ZZ]).toBeGreaterThan(0);
        solver.findContacts();
        expect(solver.contacts.count).toBe(1);
        expect(Object.is(solver.contacts.manifolds.normalZ[0], 0)).toBe(true);
        solver.solve(new PhysicsSettings(), STEP_SECONDS);
        expect([Object.is(bodies.velocityZ[crate], OUT_OF_PLANE_UNITS_PER_SECOND), Object.is(bodies.angularX[crate], TILT_X_RADIANS_PER_SECOND),
            Object.is(bodies.angularY[crate], TILT_Y_RADIANS_PER_SECOND)]).toEqual([true, true, true]);
        expect(bodies.angularZ[crate]).not.toBe(SPIN_Z_RADIANS_PER_SECOND);
    });

    test("a body without inverse inertia keeps its angular velocity", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver();
        const shapes = [floorShape(), {...restingCrate(CRATE, 0), turnZRadians: PLANAR_TURN_RADIANS}];
        gather(snapshot, KEEP_Z, shapes);
        solver.beginTick(snapshot);
        const crate = makeDynamic(solver, snapshot, CRATE, shapes[1], WITHOUT_SPIN), bodies = solver.bodies;
        bodies.setVelocity(crate, 0, FALLING_UNITS_PER_SECOND, 0);
        bodies.setAngularVelocity(crate, TILT_X_RADIANS_PER_SECOND, TILT_Y_RADIANS_PER_SECOND, SPIN_Z_RADIANS_PER_SECOND);
        solver.findContacts();
        solver.solve(new PhysicsSettings(), STEP_SECONDS);
        expect([bodies.angularX[crate], bodies.angularY[crate], bodies.angularZ[crate]]).toEqual([TILT_X_RADIANS_PER_SECOND, TILT_Y_RADIANS_PER_SECOND, SPIN_Z_RADIANS_PER_SECOND]);
    });

    test("solving before beginTick throws", () => {
        const solver = new ContactSolver();
        expect(() => solver.findContacts()).toThrow("ContactSolver: call beginTick(snapshot)");
    });
});

describe("ContactSolver warm starting", () => {
    function findTick(solver: ContactSolver, snapshot: OwnerSnapshot, shapes: readonly Shape[], dynamicOwners: readonly Entity[]): void {
        gather(snapshot, KEEP_Z, shapes);
        solver.beginTick(snapshot);
        for (const owner of dynamicOwners) {
            const shape = shapes.find(candidate => candidate.owner === owner)!;
            const slot = makeDynamic(solver, snapshot, owner, shape, WITH_SPIN);
            solver.bodies.setVelocity(slot, 0, FALLING_UNITS_PER_SECOND, 0);
            solver.bodies.setMotion(slot, FULL_GRAVITY, NO_DAMPING_PER_SECOND, NO_DAMPING_PER_SECOND);
        }
        solver.findContacts();
    }

    function solveTick(solver: ContactSolver, snapshot: OwnerSnapshot, shapes: readonly Shape[], dynamicOwners: readonly Entity[]): void {
        findTick(solver, snapshot, shapes, dynamicOwners);
        solver.solve(new PhysicsSettings(), STEP_SECONDS);
    }

    test("a manifold inserted before others in key order starts at zero while the matched one keeps last tick's impulses", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver();
        const lifted = {...restingCrate(CRATE, -FAR_X / 2), y: FLOOR_TOP_Y + 2 * HALF_UNIT}, landed = restingCrate(CRATE, -FAR_X / 2);
        const resting = restingCrate(OTHER_CRATE, 0);
        solveTick(solver, snapshot, [lifted, floorShape(), resting], [CRATE, OTHER_CRATE]);
        expect(keysOf(solver)).toEqual([[2, 1, 0, 0]]);
        const restingImpulses = normalImpulsesOf(solver, 0);
        expect(restingImpulses.some(impulse => impulse > 0)).toBe(true);
        findTick(solver, snapshot, [landed, floorShape(), resting], [CRATE, OTHER_CRATE]);
        expect(keysOf(solver)).toEqual([[0, 1, 0, 0], [2, 1, 0, 0]]);
        expect(normalImpulsesOf(solver, 0).every(impulse => impulse === 0)).toBe(true);
        expect(normalImpulsesOf(solver, 1)).toEqual(restingImpulses);
    });

    test("impulses are dropped when the snapshot advanced more than one gather since the last collection", () => {
        const snapshot = new OwnerSnapshot(), solver = new ContactSolver(), shapes = [floorShape(), restingCrate(CRATE, 0)];
        solveTick(solver, snapshot, shapes, [CRATE]);
        expect(normalImpulsesOf(solver, 0).some(impulse => impulse > 0)).toBe(true);
        gather(snapshot, KEEP_Z, shapes);
        findTick(solver, snapshot, shapes, [CRATE]);
        expect(normalImpulsesOf(solver, 0).every(impulse => impulse === 0)).toBe(true);
    });
});
