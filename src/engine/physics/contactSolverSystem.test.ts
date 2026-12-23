import {describe, expect, test} from "../testing/harness";
import {angularVelocityAt, FixedStepMotionSystem, newWorldWithRigidBodies, positionAt, rotationAt, runTicks, STEP_MS, TICKS_PER_SECOND, velocityAt} from "../testing/physicsTestRig";
import {Component} from "../core/component";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import type {ReadonlyVec3} from "../math/types/vec";
import {AngularVelocity} from "../motion/angularVelocity";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {AABBCollider} from "./aabbCollider";
import {AfterPhysicsSystemGroup} from "./afterPhysicsSystemGroup";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {ContactEvents} from "./contactEvents";
import {ContactSolverSystem} from "./contactSolverSystem";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsWorld} from "./physicsWorld";
import {Sleeping} from "./sleeping";
import {INERTIA_STRIDE, INERTIA_XX} from "./solver/bodyInertia";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const SLOP_UNITS = new PhysicsSettings().contactSlopUnits;
const GRAVITY_UNITS_PER_SECOND_SQUARED = -Vec.y(new PhysicsSettings().gravityUnitsPerSecondSquared);
const FLOOR_TOP_Y = 0, FLOOR_HALF_UNITS = 50, FLOOR_HALF_THICKNESS_UNITS = 0.5;
const HALF_UNIT = 0.5;
const DROP_GAP_UNITS = 1;
const SETTLE_TICKS = 240, TUMBLE_SETTLE_TICKS = 600, STAY_TICKS = 300, STACK_TICKS = 600;
const REST_DEPTH_TOLERANCE_UNITS = 1e-4;
const REST_SPEED_UNITS_PER_SECOND = 1e-5;
const CREEP_UNITS = 1e-6;
const FLAT_TOLERANCE_DEGREES = 3;
const DEGREES_PER_HALF_TURN = 180;
const STACK_LEVELS = 5, TALL_STACK_LEVELS = 10, TOWER_LEVELS = 20, STACK_GAP_UNITS = 0.01;
const STACK_STAGGER_UNITS = 0.01, STAGGER_PERIOD = 3, NO_STAGGER = 0, FLAT_HALF_Z = 0;
const STACK_LEAN_TOLERANCE_UNITS = 0.02;
const JOINT_DEPTH_SLOPS = 2;
const BOUNCY = 0.5, NO_BOUNCE = 0, ELASTIC = 1;
const DROP_HEIGHT_UNITS = 2, SLOW_DROP_HEIGHT_UNITS = 0.03;
const REBOUND_RATIO_TOLERANCE = 0.1;
const NO_REBOUND_TOLERANCE_UNITS = 1e-6;
const BOUNCE_TICKS = 300;
const SLIDE_SPEED_UNITS_PER_SECOND = 3, SLIDE_TICKS = 120;
const FRICTIONLESS = 0;
const STOP_SPEED_UNITS_PER_SECOND = 1e-3;
const SLIDE_STOP_TICK_TOLERANCE = 6;
const FLOAT_DIGITS = 9, EXCHANGE_DIGITS = 6, SLOWDOWN_DIGITS = 4, FRICTIONLESS_SPEED_DIGITS = 6;
const SPHERE_RADIUS_UNITS = 0.5, SPHERE_START_X = 1.5, SPHERE_SPEED_UNITS_PER_SECOND = 2;
const HEAVY_MASS = 3, LIGHT_MASS = 1;
const COLLISION_TICKS = 60;
const NO_GRAVITY = 0;
const PLATFORM_HALF_X = 2, PLATFORM_HALF_Y = 0.25, PLATFORM_LIFT_UNITS_PER_SECOND = 1, LIFT_TICKS = 60;
const LIFT_TOLERANCE_UNITS = 0.02;
const TRIGGER_HALF_UNITS = 1, TRIGGER_TOP_Y = 3, FALL_START_Y = 5, FALL_TICKS = 70;
const TRIGGER_REFERENCE_X = 20;
const PART_OFFSET_X = 0.4;
const COMPOUND_PARTS = 2;
const PLANAR_TURN_RADIANS = 0.4;
const SLIDE_UNITS_PER_SECOND = 2, OUT_OF_PLANE_UNITS_PER_SECOND = 2, OUT_OF_PLANE_RADIANS_PER_SECOND = 1e-3;
const QUARTER_TURN_RADIANS = Math.PI / 2;
const TILT_X_RADIANS = 0.5, TILT_Z_RADIANS = 0.6;
const DETERMINISM_TICKS = 300;
const KEEP_Z = false, IGNORE_Z = true;
const WITH_SLEEPING = true, WITHOUT_SLEEPING = false;
const NEVER_SLEEPS = false;
const NEVER_ASLEEP = -1;
const STACK_SLEEP_TICKS = 120, RESTING_SLEEP_TICKS = 60, FALL_CHECK_TICKS = 10;
const TICKS_TO_SLEEP = Math.round(new PhysicsSettings().secondsToSleep * TICKS_PER_SECOND);
const PLANES = [KEEP_Z, IGNORE_Z];
const MIDDLE_LEVEL = 2;
const DROPPED_BOX_MANIFOLDS = 1;
const LIFT_UNITS = 1, FLOOR_DROP_UNITS = 0.5;
const WALL_START_X = -1.5, WALL_HALF_X = 0.25, WALL_HALF_Y = 0.4, WALL_HALF_Z = 1, WALL_CLEARANCE_UNITS = 0.2;
const WALL_SPEED_UNITS_PER_SECOND = 1, WALL_APPROACH_TICKS = 30, WALL_PUSH_TICKS = 90;
const WITH_SPIN = true, WITHOUT_SPIN = false;
const X_AXIS = Vec.alloc3(1, 0, 0), Z_AXIS = Vec.alloc3(0, 0, 1);
const UNIT_Y = 1;
const AXIS_X_ROW = 0, AXIS_Y_ROW = 1;
const CROWD = 301, CROWD_ROW = 25, CROWD_SPACING_UNITS = 1.75, CROWD_TOLERANCE = 1e-4;
const SLEEP_ROUNDS = 2;
const ONE_TICK = 1, TWO_TICKS = 2;
const BLOCK_HALF_UNITS = 0.5, BLOCK_OVERLAP_UNITS = 0.1, BLOCK_GAP_UNITS = 0.2;
const CORNER_OFFSET_UNITS = 0.9;
const PUSH_OUT_TOLERANCE_UNITS = 1e-3;
const WALL_STEP_UNITS = WALL_SPEED_UNITS_PER_SECOND / TICKS_PER_SECOND;
const TAGGED_STACK_LEVELS = 3, BOTTOM_LEVEL = 0, TAGGED_MIDDLE_LEVEL = 1;
const FLOOR_LEVEL = -1;
const REMOVED_LEVELS: readonly (readonly [string, number])[] = [["floor under", FLOOR_LEVEL], ["bottom box of", BOTTOM_LEVEL], ["middle box of", TAGGED_MIDDLE_LEVEL]];
const BELL_ARM_UNITS = 1, BIG_BELL_RADIUS_UNITS = 0.5, SMALL_BELL_RADIUS_UNITS = 0.25;
const DUMBBELL_CENTRE_X_UNITS = BELL_ARM_UNITS * (BIG_BELL_RADIUS_UNITS ** 3 - SMALL_BELL_RADIUS_UNITS ** 3) / (BIG_BELL_RADIUS_UNITS ** 3 + SMALL_BELL_RADIUS_UNITS ** 3);
const DUMBBELL_CENTRE: readonly number[] = [DUMBBELL_CENTRE_X_UNITS, 0, 0];
const DUMBBELL_HEIGHT_UNITS = 0;
const SPIN_RADIANS_PER_SECOND = 2;
const FREE_SPIN_TICKS = 120, SPINNING_FALL_TICKS = 30;
const CENTRE_DRIFT_TOLERANCE_UNITS = 1e-6;
const ARM_LENGTH_DIGITS = 6;
const HAMMER_HEAD_X_UNITS = 1.5;
const PEDESTAL_HALF_Y = 0.5, PEDESTAL_HALF_Z = 2, NARROW_PEDESTAL_HALF_X = 0.5, WIDE_PEDESTAL_HALF_X = 1.25;
const LONG_REST_TICKS = 3000;
const TIP_TICKS = 120, TIPPED_DROP_UNITS = 1, UPRIGHT_SLEEP_TICKS = 120;

type Quaternion = [number, number, number, number];

const NO_TURN: Quaternion = [0, 0, 0, 1];
const QUARTER_TURN_ABOUT_Z: Quaternion = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
const EXACT_QUARTER_TURNS: Quaternion = [0.5, -0.5, 0.5, 0.5];
const RESTING_TURNS: readonly (readonly [string, Quaternion])[] = [["the float32-rounded quarter turn (0, 0, √½, √½)", QUARTER_TURN_ABOUT_Z],
    ["the exact quarter turns (0.5, -0.5, 0.5, 0.5)", EXACT_QUARTER_TURNS]];

class Crate extends Component {
}

class CrateContacts extends System {
    public readonly contacts = new ContactEvents(this, [Crate]);
    public entered = 0;
    public exited = 0;
    public stayed = 0;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    onUpdate(): void {
        this.contacts.update();
        this.entered += this.contacts.entered.count;
        this.exited += this.contacts.exited.count;
        this.stayed = this.contacts.stayed.count;
    }
}

interface BoxOptions {
    readonly half?: number;
    readonly halfZ?: number;
    readonly rotation?: Quaternion;
    readonly spin?: boolean;
    readonly body?: PhysicsBody;
    readonly tags?: readonly Component[];
}

function newWorld(ignoreZ: boolean = KEEP_Z, sleepingEnabled: boolean = WITH_SLEEPING): World {
    return newWorldWithRigidBodies(FixedStepMotionSystem, settings => {
        settings.ignoreZ = ignoreZ;
        settings.sleepingEnabled = sleepingEnabled;
    });
}

function bodyOf(motionType: BodyMotionType = BodyMotionType.Dynamic): PhysicsBody {
    return new PhysicsBody(motionType);
}

function bodyWith(configure: (body: PhysicsBody) => void, motionType: BodyMotionType = BodyMotionType.Dynamic): PhysicsBody {
    const body = new PhysicsBody(motionType);
    configure(body);
    return body;
}

function spawnFloor(world: World, extra: readonly Component[] = [], halfZ: number = FLOOR_HALF_UNITS): Entity {
    return world.entityManager.createEntity("floor", [new LocalPosition(0, FLOOR_TOP_Y - FLOOR_HALF_THICKNESS_UNITS, 0),
        new AABBCollider(FLOOR_HALF_UNITS, FLOOR_HALF_THICKNESS_UNITS, halfZ), ...extra]);
}

function spawnBox(world: World, name: string, x: number, y: number, z: number, options: BoxOptions = {}): Entity {
    const half = options.half ?? HALF_UNIT, rotation = options.rotation ?? NO_TURN;
    const components: Component[] = [new LocalPosition(x, y, z), new LocalRotation(...rotation), new LocalToWorld(),
        new BoxCollider(half, half, options.halfZ ?? half), new Velocity(), options.body ?? bodyOf(), ...(options.tags ?? [])];
    if (options.spin ?? WITH_SPIN) components.push(new AngularVelocity());
    return world.entityManager.createEntity(name, components);
}

function spawnSphere(world: World, name: string, x: number, y: number, body: PhysicsBody, velocityX: number = 0): Entity {
    const ball = world.entityManager.createEntity(name, [new LocalPosition(x, y, 0), new SphereCollider(SPHERE_RADIUS_UNITS), new Velocity(), body]);
    velocityOf(world, ball).xUnitsPerSecond = velocityX;
    return ball;
}

function velocityOf(world: World, entity: Entity): Velocity {
    return world.entityManager.getComponent<Velocity>(entity, Velocity)!;
}

function angularOf(world: World, entity: Entity): AngularVelocity {
    return world.entityManager.getComponent<AngularVelocity>(entity, AngularVelocity)!;
}

function length(values: readonly number[]): number {
    return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
}

function speedOf(world: World, entity: Entity): number {
    return length(velocityAt(world, entity));
}

function spinOf(world: World, entity: Entity): number {
    return length(angularVelocityAt(world, entity));
}

function isAtRest(world: World, entity: Entity): boolean {
    return speedOf(world, entity) < REST_SPEED_UNITS_PER_SECOND && spinOf(world, entity) < REST_SPEED_UNITS_PER_SECOND;
}

function turnAbout(axis: ReadonlyVec3, radians: number): Quaternion {
    return Vec.toArray(Quaternions.qFromAxisAngle(axis, radians)) as Quaternion;
}

function then(first: Quaternion, second: Quaternion): Quaternion {
    return Vec.toArray(Quaternions.qMul(Vec.alloc4(...second), Vec.alloc4(...first))) as Quaternion;
}

function axisYComponents([x, y, z, w]: readonly number[]): number[] {
    return [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)];
}

function mostUprightAxisDegrees(rotation: readonly number[]): number {
    const upright = Math.min(UNIT_Y, Math.max(...axisYComponents(rotation).map(Math.abs)));
    return Math.acos(upright) * DEGREES_PER_HALF_TURN / Math.PI;
}

function bottomOf(world: World, entity: Entity, half: number = HALF_UNIT): number {
    return positionAt(world, entity)[AXIS_Y_ROW] - half;
}

function slotOf(world: World, entity: Entity): number {
    return world.resources.get(PhysicsWorld).ownerSlotOf(entity);
}

describe("ContactSolverSystem", () => {
    test("a box dropped onto a body-less floor comes to rest inside the slop and stays at rest", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0);
        runTicks(world, SETTLE_TICKS);
        expect(Math.abs(bottomOf(world, crate) - (FLOOR_TOP_Y - SLOP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS);
        expect(isAtRest(world, crate)).toBe(true);
        const settled = positionAt(world, crate);
        let moved = false;
        for (let tick = 0; tick < STAY_TICKS; tick++) {
            world.step(STEP_MS);
            if (!isAtRest(world, crate)) moved = true;
        }
        expect(moved).toBe(false);
        positionAt(world, crate).forEach((value, k) => expect(Math.abs(value - settled[k])).toBeLessThan(CREEP_UNITS));
    });

    test("a tilted box with AngularVelocity tumbles and settles flat on a face", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const tilt = then(turnAbout(X_AXIS, TILT_X_RADIANS), turnAbout(Z_AXIS, TILT_Z_RADIANS));
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {rotation: tilt});
        expect(mostUprightAxisDegrees(rotationAt(world, crate))).toBeGreaterThan(FLAT_TOLERANCE_DEGREES);
        runTicks(world, TUMBLE_SETTLE_TICKS);
        expect(mostUprightAxisDegrees(rotationAt(world, crate))).toBeLessThan(FLAT_TOLERANCE_DEGREES);
        expect(isAtRest(world, crate)).toBe(true);
    });

    test("the same tilted box without AngularVelocity keeps its rotation and rests on a corner", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const tilt = then(turnAbout(X_AXIS, TILT_X_RADIANS), turnAbout(Z_AXIS, TILT_Z_RADIANS));
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {rotation: tilt, spin: WITHOUT_SPIN});
        const start = rotationAt(world, crate);
        runTicks(world, SETTLE_TICKS);
        expect(rotationAt(world, crate)).toEqual(start);
        expect(speedOf(world, crate)).toBeLessThan(REST_SPEED_UNITS_PER_SECOND);
        expect(positionAt(world, crate)[AXIS_Y_ROW]).toBeGreaterThan(FLOOR_TOP_Y + HALF_UNIT);
    });

    test("boxes past every array's first capacity land, bounce and slide like the first one", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING), bodyIn = () => bodyWith(body => {
            body.restitution = BOUNCY;
            body.linearDampingPerSecond = 1;
        });
        spawnFloor(world);
        const boxes = Array.from({length: CROWD}, (_, k) => {
            const box = spawnBox(world, "box", (k % CROWD_ROW) * CROWD_SPACING_UNITS - FLOOR_HALF_UNITS / 2, FLOOR_TOP_Y + DROP_GAP_UNITS, Math.floor(k / CROWD_ROW) * CROWD_SPACING_UNITS, {body: bodyIn()});
            velocityOf(world, box).xUnitsPerSecond = SLIDE_SPEED_UNITS_PER_SECOND;
            if (k === 0) runTicks(world, ONE_TICK);
            return box;
        });
        world.entityManager.destroyEntity(boxes.shift()!);
        let touched = false, largestDifference = 0;
        for (let tick = 0; tick < COLLISION_TICKS; tick++) {
            world.step(STEP_MS);
            const [expected, ...others] = boxes.map(box => [positionAt(world, box)[AXIS_Y_ROW], ...velocityAt(world, box), ...angularVelocityAt(world, box)]);
            largestDifference = Math.max(largestDifference, ...others.flatMap(state => state.map((value, k) => Math.abs(value - expected[k]))));
            if (world.tryGetSystem(ContactSolverSystem)!.solver.contacts.count === boxes.length) touched = true;
        }
        expect(touched).toBe(true);
        expect(largestDifference).toBeLessThan(CROWD_TOLERANCE);
    });

    for (const ignoreZ of PLANES) {
        test(`a staggered stack of twenty boxes stays standing for 600 ticks${ignoreZ ? " ignoring z" : ""}`, () => {
            const world = newWorld(ignoreZ, WITHOUT_SLEEPING), halfZ = ignoreZ ? FLAT_HALF_Z : HALF_UNIT;
            spawnFloor(world, [], ignoreZ ? FLAT_HALF_Z : FLOOR_HALF_UNITS);
            const top = topOf(spawnStaggeredStack(world, TOWER_LEVELS, halfZ));
            expect(topLeanOver(world, top, STACK_TICKS)).toBeLessThan(STACK_LEAN_TOLERANCE_UNITS);
            const sunk = FLOOR_TOP_Y + (2 * TOWER_LEVELS - 1) * HALF_UNIT - positionAt(world, top)[AXIS_Y_ROW];
            expect([sunk >= 0, sunk <= TOWER_LEVELS * JOINT_DEPTH_SLOPS * SLOP_UNITS]).toEqual([true, true]);
        });
    }
});

function spawnStaggeredStack(world: World, levels: number, halfZ: number = HALF_UNIT): Entity[] {
    const staggerZ = halfZ === FLAT_HALF_Z ? NO_STAGGER : STACK_STAGGER_UNITS;
    return Array.from({length: levels}, (_, level) => spawnBox(world, `crate ${level}`, STACK_STAGGER_UNITS * (level % STAGGER_PERIOD - 1),
        FLOOR_TOP_Y + HALF_UNIT + level * (2 * HALF_UNIT + STACK_GAP_UNITS) + STACK_GAP_UNITS, staggerZ * ((level + 1) % STAGGER_PERIOD - 1), {halfZ}));
}

function topOf(stack: readonly Entity[]): Entity {
    return stack[stack.length - 1];
}

function topLeanOver(world: World, top: Entity, ticks: number): number {
    const [startX, , startZ] = positionAt(world, top);
    let lean = 0;
    for (let tick = 0; tick < ticks; tick++) {
        world.step(STEP_MS);
        const [x, , z] = positionAt(world, top);
        lean = Math.max(lean, Math.hypot(x - startX, z - startZ));
    }
    return lean;
}

function firstReboundPeak(restitution: number, dropHeightUnits: number): number {
    const world = newWorld();
    spawnFloor(world);
    const ball = spawnSphere(world, "ball", 0, FLOOR_TOP_Y + dropHeightUnits + SPHERE_RADIUS_UNITS, bodyWith(body => body.restitution = restitution));
    let touched = false, peak = -Infinity;
    for (let tick = 0; tick < BOUNCE_TICKS; tick++) {
        world.step(STEP_MS);
        const rising = velocityOf(world, ball).yUnitsPerSecond > 0;
        if (rising) touched = true;
        if (touched) peak = Math.max(peak, bottomOf(world, ball, SPHERE_RADIUS_UNITS));
        if (touched && !rising && peak > bottomOf(world, ball, SPHERE_RADIUS_UNITS)) break;
    }
    return peak;
}

describe("ContactSolverSystem restitution and friction", () => {
    test("a sphere with restitution 0.5 rebounds to about e squared times its drop height", () => {
        const peak = firstReboundPeak(BOUNCY, DROP_HEIGHT_UNITS), expected = BOUNCY * BOUNCY * DROP_HEIGHT_UNITS;
        expect(Math.abs(peak - expected) / expected).toBeLessThan(REBOUND_RATIO_TOLERANCE);
    });

    test("restitution 0 does not bounce, and an impact slower than the threshold does not bounce whatever the restitution", () => {
        expect(firstReboundPeak(NO_BOUNCE, DROP_HEIGHT_UNITS)).toBeLessThan(FLOOR_TOP_Y + NO_REBOUND_TOLERANCE_UNITS);
        expect(firstReboundPeak(BOUNCY, SLOW_DROP_HEIGHT_UNITS)).toBeLessThan(FLOOR_TOP_Y + NO_REBOUND_TOLERANCE_UNITS);
    });

    test("a box sliding on the floor decelerates at friction times gravity and stops", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + HALF_UNIT - SLOP_UNITS, 0);
        runTicks(world, ONE_TICK);
        velocityOf(world, crate).xUnitsPerSecond = SLIDE_SPEED_UNITS_PER_SECOND;
        const friction = new PhysicsBody().friction, slowdownPerTick = friction * GRAVITY_UNITS_PER_SECOND_SQUARED / TICKS_PER_SECOND;
        let stoppedAt = -1, previous = SLIDE_SPEED_UNITS_PER_SECOND;
        for (let tick = 1; tick <= SLIDE_TICKS; tick++) {
            world.step(STEP_MS);
            const speed = velocityOf(world, crate).xUnitsPerSecond;
            if (previous > slowdownPerTick) expect(previous - speed).toBeCloseTo(slowdownPerTick, SLOWDOWN_DIGITS);
            if (stoppedAt < 0 && Math.abs(speed) < STOP_SPEED_UNITS_PER_SECOND) stoppedAt = tick;
            previous = speed;
        }
        expect(Math.abs(stoppedAt - SLIDE_SPEED_UNITS_PER_SECOND / slowdownPerTick)).toBeLessThan(SLIDE_STOP_TICK_TOLERANCE);
        expect(speedOf(world, crate)).toBeLessThan(REST_SPEED_UNITS_PER_SECOND);
    });

    test("with friction 0 on both the box and a static floor body the box keeps its speed", () => {
        const world = newWorld();
        spawnFloor(world, [bodyWith(body => body.friction = FRICTIONLESS, BodyMotionType.Static)]);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + HALF_UNIT - SLOP_UNITS, 0, {body: bodyWith(body => body.friction = FRICTIONLESS)});
        runTicks(world, ONE_TICK);
        velocityOf(world, crate).xUnitsPerSecond = SLIDE_SPEED_UNITS_PER_SECOND;
        runTicks(world, SLIDE_TICKS);
        expect(velocityOf(world, crate).xUnitsPerSecond).toBeCloseTo(SLIDE_SPEED_UNITS_PER_SECOND, FRICTIONLESS_SPEED_DIGITS);
        expect(positionAt(world, crate)[AXIS_X_ROW]).toBeGreaterThan(SLIDE_SPEED_UNITS_PER_SECOND * (SLIDE_TICKS - 1) / TICKS_PER_SECOND - REST_DEPTH_TOLERANCE_UNITS);
    });
});

describe("ContactSolverSystem dynamic pairs", () => {
    test("two equal spheres meeting head-on with restitution 1 exchange velocities", () => {
        const world = newWorld(), elastic = () => bodyWith(body => {
            body.restitution = ELASTIC;
            body.gravityFactor = NO_GRAVITY;
        });
        const left = spawnSphere(world, "left", -SPHERE_START_X, 0, elastic(), SPHERE_SPEED_UNITS_PER_SECOND);
        const right = spawnSphere(world, "right", SPHERE_START_X, 0, elastic(), -SPHERE_SPEED_UNITS_PER_SECOND);
        runTicks(world, COLLISION_TICKS);
        expect(velocityAt(world, left)[AXIS_X_ROW]).toBeCloseTo(-SPHERE_SPEED_UNITS_PER_SECOND, EXCHANGE_DIGITS);
        expect(velocityAt(world, right)[AXIS_X_ROW]).toBeCloseTo(SPHERE_SPEED_UNITS_PER_SECOND, EXCHANGE_DIGITS);
    });

    test("unequal spheres with restitution 0 conserve momentum", () => {
        const world = newWorld(), plain = (mass: number) => bodyWith(body => {
            body.mass = mass;
            body.gravityFactor = NO_GRAVITY;
        });
        const heavy = spawnSphere(world, "heavy", -SPHERE_START_X, 0, plain(HEAVY_MASS), SPHERE_SPEED_UNITS_PER_SECOND);
        const light = spawnSphere(world, "light", SPHERE_START_X, 0, plain(LIGHT_MASS), -SPHERE_SPEED_UNITS_PER_SECOND);
        const before = HEAVY_MASS * SPHERE_SPEED_UNITS_PER_SECOND - LIGHT_MASS * SPHERE_SPEED_UNITS_PER_SECOND;
        let touched = false;
        for (let tick = 0; tick < COLLISION_TICKS; tick++) {
            world.step(STEP_MS);
            const momentum = HEAVY_MASS * velocityAt(world, heavy)[AXIS_X_ROW] + LIGHT_MASS * velocityAt(world, light)[AXIS_X_ROW];
            expect(momentum).toBeCloseTo(before, FLOAT_DIGITS);
            if (velocityAt(world, light)[AXIS_X_ROW] > 0) touched = true;
        }
        expect(touched).toBe(true);
    });

});

describe("ContactSolverSystem triggers and compounds", () => {
    test("a dynamic box falls straight through a Trigger collider, and ContactEvents still reports the trigger contact", () => {
        const world = newWorld(), events = world.getOrCreateSystem(CrateContacts);
        const trigger = world.entityManager.createEntity("trigger", [new LocalPosition(0, TRIGGER_TOP_Y - TRIGGER_HALF_UNITS, 0),
            new AABBCollider(TRIGGER_HALF_UNITS, TRIGGER_HALF_UNITS, TRIGGER_HALF_UNITS), new Trigger()]);
        const crate = spawnBox(world, "crate", 0, FALL_START_Y, 0, {tags: [new Crate()]});
        const reference = spawnBox(world, "reference", TRIGGER_REFERENCE_X, FALL_START_Y, 0);
        let touchedTrigger = false;
        for (let tick = 0; tick < FALL_TICKS; tick++) {
            world.step(STEP_MS);
            if (events.contacts.stayed.count > 0) {
                touchedTrigger = true;
                expect(events.contacts.stayed.otherAt(0)).toBe(trigger);
            }
            expect([velocityAt(world, crate), angularVelocityAt(world, crate)]).toEqual([velocityAt(world, reference), angularVelocityAt(world, reference)]);
            expect(positionAt(world, crate)[AXIS_Y_ROW]).toBe(positionAt(world, reference)[AXIS_Y_ROW]);
        }
        expect([touchedTrigger, events.entered, events.exited]).toEqual([true, 1, 1]);
        expect(positionAt(world, crate)[AXIS_Y_ROW]).toBeLessThan(TRIGGER_TOP_Y - 2 * TRIGGER_HALF_UNITS - HALF_UNIT);
    });

    test("a compound body rests on the floor and its own parts never collide with each other", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING), floor = spawnFloor(world);
        const root = world.entityManager.createEntity("compound", [new LocalPosition(0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0), new LocalRotation(),
            new LocalToWorld(), new Velocity(), new AngularVelocity(), bodyOf()]);
        for (const side of [-1, 1]) {
            world.entityManager.createEntity(`part ${side}`, [new LocalPosition(side * PART_OFFSET_X, 0, 0), new BoxCollider(HALF_UNIT, HALF_UNIT, HALF_UNIT), new Parent(root)]);
        }
        runTicks(world, SETTLE_TICKS);
        expect(isAtRest(world, root)).toBe(true);
        expect(Math.abs(bottomOf(world, root) - (FLOOR_TOP_Y - SLOP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS);
        const contacts = world.tryGetSystem(ContactSolverSystem)!.solver.contacts;
        const pairs = Array.from({length: contacts.count}, (_, m) => [contacts.bodyA[m], contacts.bodyB[m], contacts.partA[m]]);
        expect(pairs).toEqual(Array.from({length: COMPOUND_PARTS}, (_, part) => [slotOf(world, root), slotOf(world, floor), part]));
    });

    test("a moving body whose colliders are children but which has no LocalToWorld throws, naming it", () => {
        const world = newWorld();
        spawnFloor(world);
        const root = world.entityManager.createEntity("loose", [new LocalPosition(0, HALF_UNIT, 0), new Velocity(), bodyOf()]);
        world.entityManager.createEntity("part", [new LocalPosition(), new BoxCollider(), new Parent(root)]);
        expect(() => runTicks(world, TWO_TICKS)).toThrow(`body "loose" (entity ${root}) has colliders but no LocalToWorld`);
    });
});

describe("ContactSolverSystem under ignoreZ", () => {
    test("a 2D box turned about z lands and settles flat on a 2D floor", () => {
        const world = newWorld(IGNORE_Z, WITHOUT_SLEEPING);
        spawnFloor(world, [], 0);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {halfZ: 0, rotation: turnAbout(Z_AXIS, PLANAR_TURN_RADIANS)});
        runTicks(world, TUMBLE_SETTLE_TICKS);
        const [, , qz, qw] = rotationAt(world, crate), angle = 2 * Math.atan2(qz, qw);
        const fromQuarter = Math.abs(angle - Math.round(angle / QUARTER_TURN_RADIANS) * QUARTER_TURN_RADIANS);
        expect(fromQuarter * DEGREES_PER_HALF_TURN / Math.PI).toBeLessThan(FLAT_TOLERANCE_DEGREES);
        expect(isAtRest(world, crate)).toBe(true);
    });

    test("z velocity and x/y angular velocity stay exactly as they are, and z velocity changes nothing in the plane", () => {
        const drop = (zUnitsPerSecond: number) => {
            const world = newWorld(IGNORE_Z);
            spawnFloor(world, [], 0);
            const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {halfZ: 0, rotation: turnAbout(Z_AXIS, PLANAR_TURN_RADIANS)});
            const velocity = velocityOf(world, crate), angular = angularOf(world, crate);
            [velocity.xUnitsPerSecond, velocity.zUnitsPerSecond] = [SLIDE_UNITS_PER_SECOND, zUnitsPerSecond];
            [angular.xRadiansPerSecond, angular.yRadiansPerSecond] = [OUT_OF_PLANE_RADIANS_PER_SECOND, -OUT_OF_PLANE_RADIANS_PER_SECOND];
            const kept = [velocity.zUnitsPerSecond, angular.xRadiansPerSecond, angular.yRadiansPerSecond], inPlane: number[] = [];
            let touched = false;
            for (let tick = 0; tick < SETTLE_TICKS; tick++) {
                world.step(STEP_MS);
                if (world.tryGetSystem(ContactSolverSystem)!.solver.contacts.count > 0) touched = true;
                expect([velocity.zUnitsPerSecond, angular.xRadiansPerSecond, angular.yRadiansPerSecond].every((value, i) => Object.is(value, kept[i]))).toBe(true);
                inPlane.push(velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, angular.zRadiansPerSecond);
            }
            expect(touched).toBe(true);
            return inPlane;
        };
        expect(drop(OUT_OF_PLANE_UNITS_PER_SECOND)).toEqual(drop(0));
    });
});

function isAsleep(world: World, entity: Entity): boolean {
    return world.entityManager.hasComponent(entity, Sleeping);
}

function ticksUntilAsleep(world: World, entities: readonly Entity[], maxTicks: number): number {
    for (let tick = 1; tick <= maxTicks; tick++) {
        world.step(STEP_MS);
        if (entities.every(entity => isAsleep(world, entity))) return tick;
    }
    return NEVER_ASLEEP;
}

function anyFellAsleepWithin(world: World, entities: readonly Entity[], ticks: number): boolean {
    let fell = false;
    for (let tick = 0; tick < ticks; tick++) {
        world.step(STEP_MS);
        if (entities.some(entity => isAsleep(world, entity))) fell = true;
    }
    return fell;
}

function anyWokeWithin(world: World, entities: readonly Entity[], ticks: number): boolean {
    let woke = false;
    for (let tick = 0; tick < ticks; tick++) {
        world.step(STEP_MS);
        if (entities.some(entity => !isAsleep(world, entity))) woke = true;
    }
    return woke;
}

function motionStateOf(world: World, entities: readonly Entity[]): number[] {
    return entities.flatMap(entity => [...positionAt(world, entity), ...rotationAt(world, entity), ...velocityAt(world, entity), ...angularVelocityAt(world, entity)]);
}

function spawnRestingBox(world: World, name: string, x: number, options: BoxOptions = {}): Entity {
    return spawnBox(world, name, x, FLOOR_TOP_Y + HALF_UNIT - SLOP_UNITS, 0, options);
}

function spawnCollider(world: World, name: string, x: number, y: number, collider: Component, extra: readonly Component[] = []): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(x, y, 0), collider, ...extra]);
}

function spawnTaggedRestingStack(world: World): Entity[] {
    return Array.from({length: TAGGED_STACK_LEVELS}, (_, level) =>
        spawnBox(world, `tagged ${level}`, 0, FLOOR_TOP_Y + HALF_UNIT - SLOP_UNITS + level * (2 * HALF_UNIT - SLOP_UNITS), 0, {tags: [new Sleeping()]}));
}

function spawnKinematic(world: World, x: number, y: number, halfX: number, halfY: number): Entity {
    return world.entityManager.createEntity("kinematic", [new LocalPosition(x, y, 0), new LocalToWorld(), new BoxCollider(halfX, halfY, WALL_HALF_Z), new Velocity(), bodyOf(BodyMotionType.Kinematic)]);
}

function sleepingCrate(): {world: World, crate: Entity, floor: Entity} {
    const world = newWorld(), floor = spawnFloor(world), crate = spawnRestingBox(world, "crate", 0);
    expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
    return {world, crate, floor};
}

function sleepingStack(): {world: World, stack: Entity[]} {
    const world = newWorld();
    spawnFloor(world);
    const stack = spawnStaggeredStack(world, STACK_LEVELS);
    expect(ticksUntilAsleep(world, stack, STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
    return {world, stack};
}

describe("ContactSolverSystem sleeping", () => {
    for (const ignoreZ of PLANES) {
        test(`a staggered stack of ten boxes falls asleep within ${STACK_SLEEP_TICKS} ticks and then stays bitwise still${ignoreZ ? " ignoring z" : ""}`, () => {
            const world = newWorld(ignoreZ);
            spawnFloor(world, [], ignoreZ ? FLAT_HALF_Z : FLOOR_HALF_UNITS);
            const stack = spawnStaggeredStack(world, TALL_STACK_LEVELS, ignoreZ ? FLAT_HALF_Z : HALF_UNIT);
            expect(ticksUntilAsleep(world, stack, STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
            const asleep = motionStateOf(world, stack);
            expect(stack.every(box => speedOf(world, box) === 0 && spinOf(world, box) === 0)).toBe(true);
            expect(anyWokeWithin(world, stack, STAY_TICKS)).toBe(false);
            expect(motionStateOf(world, stack)).toEqual(asleep);
        });
    }

    test("a box dropped onto a sleeping stack wakes every box in the stack, and the stack falls asleep again with it", () => {
        const {world, stack} = sleepingStack();
        const dropped = spawnBox(world, "dropped", 0, positionAt(world, topOf(stack))[AXIS_Y_ROW] + 2 * HALF_UNIT + DROP_GAP_UNITS, 0);
        let everyBoxAwake = false;
        for (let tick = 0; tick < SETTLE_TICKS && !everyBoxAwake; tick++) {
            world.step(STEP_MS);
            everyBoxAwake = stack.every(box => !isAsleep(world, box));
        }
        const solver = world.tryGetSystem(ContactSolverSystem)!.solver, inertia = solver.bodies.inverseInertia;
        expect([everyBoxAwake, solver.contacts.count]).toEqual([true, STACK_LEVELS + DROPPED_BOX_MANIFOLDS]);
        expect(stack.every(box => inertia[slotOf(world, box) * INERTIA_STRIDE + INERTIA_XX] > 0)).toBe(true);
        expect(ticksUntilAsleep(world, [...stack, dropped], STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
    });

    for (const sleepingEnabled of [WITH_SLEEPING, WITHOUT_SLEEPING]) {
        test(`a box resting on the floor, ${sleepingEnabled ? "asleep" : "awake"}, reports one contact that stays`, () => {
            const world = newWorld(KEEP_Z, sleepingEnabled), events = world.getOrCreateSystem(CrateContacts);
            spawnFloor(world);
            const crate = spawnRestingBox(world, "crate", 0, {tags: [new Crate()]});
            runTicks(world, RESTING_SLEEP_TICKS);
            let alwaysTouching = true;
            for (let tick = 0; tick < STAY_TICKS; tick++) {
                world.step(STEP_MS);
                if (events.stayed !== 1) alwaysTouching = false;
            }
            expect([events.entered, events.exited, alwaysTouching, isAsleep(world, crate)]).toEqual([1, 0, true, sleepingEnabled]);
        });
    }

    test("writing Velocity on a sleeping box wakes it and it slides", () => {
        const {world, crate} = sleepingCrate(), startX = positionAt(world, crate)[AXIS_X_ROW];
        velocityOf(world, crate).xUnitsPerSecond = SLIDE_SPEED_UNITS_PER_SECOND;
        runTicks(world, ONE_TICK);
        const movedX = positionAt(world, crate)[AXIS_X_ROW];
        expect([isAsleep(world, crate), movedX > startX]).toEqual([false, true]);
        runTicks(world, FALL_CHECK_TICKS);
        expect(positionAt(world, crate)[AXIS_X_ROW]).toBeGreaterThan(movedX);
    });

    test("moving a sleeping box, or the body-less floor under it, by LocalPosition wakes it and it falls onto the floor, however often it slept", () => {
        for (const [moved, change, floorDrop] of [["crate", LIFT_UNITS, 0], ["floor", -FLOOR_DROP_UNITS, FLOOR_DROP_UNITS]] as const) {
            const {world, crate, floor} = sleepingCrate();
            for (let round = 1; round <= SLEEP_ROUNDS; round++) {
                world.entityManager.getComponent<LocalPosition>(moved === "crate" ? crate : floor, LocalPosition)!.y += change;
                runTicks(world, ONE_TICK);
                expect(isAsleep(world, crate)).toBe(false);
                runTicks(world, SETTLE_TICKS);
                expect(Math.abs(bottomOf(world, crate) - (FLOOR_TOP_Y - floorDrop * round - SLOP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS);
                expect(isAsleep(world, crate)).toBe(true);
            }
        }
    });

    test("a kinematic platform that starts lifting wakes the sleeping box on it, lifts it and keeps its own velocity", () => {
        const world = newWorld(), crate = spawnRestingBox(world, "crate", 0);
        const platform = spawnKinematic(world, 0, FLOOR_TOP_Y - PLATFORM_HALF_Y, PLATFORM_HALF_X, PLATFORM_HALF_Y);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const restingY = positionAt(world, crate)[AXIS_Y_ROW];
        velocityOf(world, platform).yUnitsPerSecond = PLATFORM_LIFT_UNITS_PER_SECOND;
        runTicks(world, ONE_TICK);
        expect(isAsleep(world, crate)).toBe(false);
        runTicks(world, LIFT_TICKS - ONE_TICK);
        const lifted = positionAt(world, crate)[AXIS_Y_ROW] - restingY;
        expect(Math.abs(lifted - PLATFORM_LIFT_UNITS_PER_SECOND * LIFT_TICKS / TICKS_PER_SECOND)).toBeLessThan(LIFT_TOLERANCE_UNITS);
        expect(velocityAt(world, platform)).toEqual([0, PLATFORM_LIFT_UNITS_PER_SECOND, 0]);
    });

    for (const pusher of ["kinematic wall", "body-less wall slid by its LocalPosition"]) {
        test(`a ${pusher} moving into a sleeping box wakes it only on contact and then pushes it`, () => {
            const {world, crate} = sleepingCrate(), startX = positionAt(world, crate)[AXIS_X_ROW], y = FLOOR_TOP_Y + WALL_CLEARANCE_UNITS + WALL_HALF_Y;
            const isKinematic = pusher === "kinematic wall";
            const wall = isKinematic ? spawnKinematic(world, WALL_START_X, y, WALL_HALF_X, WALL_HALF_Y) : spawnCollider(world, "wall", WALL_START_X, y, new AABBCollider(WALL_HALF_X, WALL_HALF_Y, WALL_HALF_Z));
            if (isKinematic) velocityOf(world, wall).xUnitsPerSecond = WALL_SPEED_UNITS_PER_SECOND;
            const push = (ticks: number): void => {
                for (let tick = 0; tick < ticks; tick++) {
                    if (!isKinematic) world.entityManager.getComponent<LocalPosition>(wall, LocalPosition)!.x += WALL_STEP_UNITS;
                    world.step(STEP_MS);
                }
            };
            push(WALL_APPROACH_TICKS);
            expect([isAsleep(world, crate), positionAt(world, crate)[AXIS_X_ROW]]).toEqual([true, startX]);
            push(WALL_PUSH_TICKS);
            expect([isAsleep(world, crate), positionAt(world, crate)[AXIS_X_ROW] > startX]).toEqual([false, true]);
        });
    }

    test("a body-less collider or a still kinematic body spawned overlapping a sleeping box wakes it and pushes it out", () => {
        for (const spawnBlock of [(world: World, x: number, y: number) => spawnCollider(world, "block", x, y, new AABBCollider(BLOCK_HALF_UNITS, BLOCK_HALF_UNITS, BLOCK_HALF_UNITS)),
            (world: World, x: number, y: number) => spawnKinematic(world, x, y, BLOCK_HALF_UNITS, BLOCK_HALF_UNITS)]) {
            const {world, crate} = sleepingCrate(), [startX, crateY] = positionAt(world, crate), blockMinX = startX + HALF_UNIT - BLOCK_OVERLAP_UNITS;
            spawnBlock(world, blockMinX + BLOCK_HALF_UNITS, crateY);
            runTicks(world, ONE_TICK);
            expect(isAsleep(world, crate)).toBe(false);
            runTicks(world, SETTLE_TICKS);
            expect(positionAt(world, crate)[AXIS_X_ROW] + HALF_UNIT - blockMinX).toBeLessThan(SLOP_UNITS + PUSH_OUT_TOLERANCE_UNITS);
        }
    });

    test("a Trigger over a sleeping box, a collider beside it and one whose bounds alone overlap it leave it asleep", () => {
        const {world, crate} = sleepingCrate(), asleep = motionStateOf(world, [crate]), [x, y] = positionAt(world, crate);
        spawnCollider(world, "trigger", x, y, new AABBCollider(TRIGGER_HALF_UNITS, TRIGGER_HALF_UNITS, TRIGGER_HALF_UNITS), [new Trigger()]);
        spawnCollider(world, "beside", x - HALF_UNIT - BLOCK_GAP_UNITS - BLOCK_HALF_UNITS, y, new AABBCollider(BLOCK_HALF_UNITS, BLOCK_HALF_UNITS, BLOCK_HALF_UNITS));
        spawnCollider(world, "corner", x + CORNER_OFFSET_UNITS, y + CORNER_OFFSET_UNITS, new SphereCollider(SPHERE_RADIUS_UNITS));
        expect(anyWokeWithin(world, [crate], STAY_TICKS)).toBe(false);
        expect(motionStateOf(world, [crate])).toEqual(asleep);
    });

    for (const [name, removed] of REMOVED_LEVELS) {
        test(`a stack spawned tagged Sleeping stays put until the ${name} it is despawned, then every box above falls`, () => {
            const world = newWorld(), floor = spawnFloor(world), stack = spawnTaggedRestingStack(world), spawned = motionStateOf(world, stack);
            expect(anyWokeWithin(world, stack, STAY_TICKS)).toBe(false);
            expect(motionStateOf(world, stack)).toEqual(spawned);
            const above = stack.slice(removed + 1), restingY = above.map(box => positionAt(world, box)[AXIS_Y_ROW]);
            world.entityManager.destroyEntity(removed === FLOOR_LEVEL ? floor : stack[removed]);
            runTicks(world, FALL_CHECK_TICKS);
            expect(above.map((box, k) => [isAsleep(world, box), positionAt(world, box)[AXIS_Y_ROW] < restingY[k]])).toEqual(above.map(() => [false, true]));
        });
    }

    test("removing the Sleeping tag from one box of a sleeping stack wakes the whole stack", () => {
        const {world, stack} = sleepingStack();
        world.entityManager.removeComponent(stack[MIDDLE_LEVEL], Sleeping);
        expect(anyFellAsleepWithin(world, stack, TICKS_TO_SLEEP - ONE_TICK)).toBe(false);
        expect(ticksUntilAsleep(world, stack, STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
    });

    test("setting canSleep false on one box of a sleeping stack wakes the whole stack and keeps it awake", () => {
        const {world, stack} = sleepingStack();
        world.entityManager.getComponent<PhysicsBody>(stack[MIDDLE_LEVEL], PhysicsBody)!.canSleep = NEVER_SLEEPS;
        expect(anyFellAsleepWithin(world, stack, STACK_SLEEP_TICKS)).toBe(false);
    });

    test("a floating box falls asleep once it has been still for secondsToSleep, and losing the Sleeping tag restarts that time", () => {
        const world = newWorld(), floater = spawnBox(world, "floater", 0, FALL_START_Y, 0, {body: bodyWith(body => body.gravityFactor = NO_GRAVITY)});
        for (let round = 0; round < SLEEP_ROUNDS; round++) {
            const tick = ticksUntilAsleep(world, [floater], RESTING_SLEEP_TICKS);
            expect([tick >= TICKS_TO_SLEEP - ONE_TICK, tick <= TICKS_TO_SLEEP + ONE_TICK]).toEqual([true, true]);
            world.entityManager.removeComponent(floater, Sleeping);
        }
    });

    test("a box that takes the slot of a despawned box, asleep or nearly, starts its still time from zero", () => {
        for (const restedTicks of [RESTING_SLEEP_TICKS, TICKS_TO_SLEEP - TWO_TICKS]) {
            const world = newWorld();
            spawnFloor(world);
            const first = spawnRestingBox(world, "first", 0);
            runTicks(world, restedTicks);
            expect(isAsleep(world, first)).toBe(restedTicks === RESTING_SLEEP_TICKS);
            const slot = slotOf(world, first);
            world.entityManager.destroyEntity(first);
            runTicks(world, ONE_TICK);
            const fresh = spawnRestingBox(world, "fresh", 0);
            expect(anyFellAsleepWithin(world, [fresh], TICKS_TO_SLEEP - TWO_TICKS)).toBe(false);
            expect(slotOf(world, fresh)).toBe(slot);
        }
    });

    test("a box spawned with the Sleeping tag hangs where it is until a falling box hits it", () => {
        const world = newWorld();
        spawnFloor(world);
        const hanging = spawnBox(world, "hanging", 0, FALL_START_Y, 0, {tags: [new Sleeping()]});
        const start = positionAt(world, hanging);
        runTicks(world, RESTING_SLEEP_TICKS);
        expect([positionAt(world, hanging), isAsleep(world, hanging)]).toEqual([start, true]);
        spawnBox(world, "falling", 0, FALL_START_Y + 2 * HALF_UNIT + DROP_GAP_UNITS, 0);
        runTicks(world, SETTLE_TICKS);
        expect(positionAt(world, hanging)[AXIS_Y_ROW]).toBeLessThan(start[AXIS_Y_ROW] - DROP_GAP_UNITS);
    });

    test("running a scene that falls asleep and wakes twice gives bitwise-identical positions, rotations and velocities", () => {
        const scene = (): {slept: boolean, woke: boolean, state: number[]} => {
            const world = newWorld();
            spawnFloor(world);
            const stack = spawnStaggeredStack(world, STACK_LEVELS);
            runTicks(world, STACK_SLEEP_TICKS);
            const slept = stack.every(box => isAsleep(world, box));
            const dropped = spawnBox(world, "dropped", 0, positionAt(world, topOf(stack))[AXIS_Y_ROW] + 2 * HALF_UNIT + DROP_GAP_UNITS, 0, {rotation: then(turnAbout(X_AXIS, TILT_X_RADIANS), turnAbout(Z_AXIS, TILT_Z_RADIANS))});
            let woke = false;
            for (let tick = 0; tick < DETERMINISM_TICKS; tick++) {
                world.step(STEP_MS);
                if (stack.every(box => !isAsleep(world, box))) woke = true;
            }
            return {slept, woke, state: motionStateOf(world, [...stack, dropped])};
        };
        const first = scene(), second = scene();
        expect([first.slept, first.woke]).toEqual([true, true]);
        expect(first.state).toEqual(second.state);
    });
});

function rotated([x, y, z, w]: readonly number[], [vx, vy, vz]: readonly number[]): number[] {
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + y * tz - z * ty, vy + w * ty + z * tx - x * tz, vz + w * tz + x * ty - y * tx];
}

function worldCentreOf(world: World, root: Entity): number[] {
    const position = positionAt(world, root);
    return rotated(rotationAt(world, root), DUMBBELL_CENTRE).map((value, k) => position[k] + value);
}

function spawnDumbbell(world: World, name: string, body: PhysicsBody, tags: readonly Component[] = []): Entity {
    const root = world.entityManager.createEntity(name, [new LocalPosition(0, DUMBBELL_HEIGHT_UNITS, 0), new LocalRotation(), new LocalToWorld(),
        new Velocity(), new AngularVelocity(), body, ...tags]);
    world.entityManager.createEntity(`${name} big bell`, [new LocalPosition(BELL_ARM_UNITS, 0, 0), new SphereCollider(BIG_BELL_RADIUS_UNITS), new Parent(root)]);
    world.entityManager.createEntity(`${name} small bell`, [new LocalPosition(-BELL_ARM_UNITS, 0, 0), new SphereCollider(SMALL_BELL_RADIUS_UNITS), new Parent(root)]);
    return root;
}

function spawnHammerOnPedestal(world: World, pedestalHalfX: number): Entity {
    world.entityManager.createEntity("pedestal", [new LocalPosition(0, FLOOR_TOP_Y - PEDESTAL_HALF_Y, 0), new AABBCollider(pedestalHalfX, PEDESTAL_HALF_Y, PEDESTAL_HALF_Z)]);
    const root = world.entityManager.createEntity("hammer", [new LocalPosition(0, FLOOR_TOP_Y + HALF_UNIT - SLOP_UNITS, 0), new LocalRotation(), new LocalToWorld(),
        new Velocity(), new AngularVelocity(), bodyOf()]);
    for (const x of [0, HAMMER_HEAD_X_UNITS]) {
        world.entityManager.createEntity(`hammer part ${x}`, [new LocalPosition(x, 0, 0), new BoxCollider(HALF_UNIT, HALF_UNIT, HALF_UNIT), new Parent(root)]);
    }
    return root;
}

function spinAboutZ(world: World, entity: Entity): void {
    angularOf(world, entity).zRadiansPerSecond = SPIN_RADIANS_PER_SECOND;
}

function largestCentreDrift(world: World, root: Entity, ticks: number): number {
    const start = worldCentreOf(world, root);
    let drift = 0;
    for (let tick = 0; tick < ticks; tick++) {
        world.step(STEP_MS);
        drift = Math.max(drift, length(worldCentreOf(world, root).map((value, k) => value - start[k])));
    }
    return drift;
}

describe("ContactSolverSystem centre of mass", () => {
    test("an unequal dumbbell spun without gravity, awake or from sleep, keeps its centre of mass still while its origin circles it", () => {
        for (const tags of [[], [new Sleeping()]]) {
            const world = newWorld(), dumbbell = spawnDumbbell(world, "dumbbell", bodyWith(body => body.gravityFactor = NO_GRAVITY), tags);
            runTicks(world, TWO_TICKS);
            const start = positionAt(world, dumbbell);
            expect(isAsleep(world, dumbbell)).toBe(tags.length > 0);
            spinAboutZ(world, dumbbell);
            expect(largestCentreDrift(world, dumbbell, FREE_SPIN_TICKS)).toBeLessThan(CENTRE_DRIFT_TOLERANCE_UNITS);
            const origin = positionAt(world, dumbbell), centre = worldCentreOf(world, dumbbell);
            expect(length(origin.map((value, k) => value - centre[k]))).toBeCloseTo(DUMBBELL_CENTRE_X_UNITS, ARM_LENGTH_DIGITS);
            expect(length(origin.map((value, k) => value - start[k]))).toBeGreaterThan(DUMBBELL_CENTRE_X_UNITS);
        }
    });

    test("a hammer whose origin is over a pedestal but whose centre of mass is past its edge tips off", () => {
        const world = newWorld(), hammer = spawnHammerOnPedestal(world, NARROW_PEDESTAL_HALF_X);
        const startY = positionAt(world, hammer)[AXIS_Y_ROW];
        runTicks(world, TIP_TICKS);
        expect(positionAt(world, hammer)[AXIS_Y_ROW]).toBeLessThan(startY - TIPPED_DROP_UNITS);
    });

    test("the same hammer with its centre of mass over a wider pedestal stays upright and falls asleep", () => {
        const world = newWorld(), hammer = spawnHammerOnPedestal(world, WIDE_PEDESTAL_HALF_X);
        expect(ticksUntilAsleep(world, [hammer], UPRIGHT_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        expect(mostUprightAxisDegrees(rotationAt(world, hammer))).toBeLessThan(FLAT_TOLERANCE_DEGREES);
    });

    test("a spinning off-centre body in free fall reports its centre of mass velocity and its centre falls straight down", () => {
        const world = newWorld(), dumbbell = spawnDumbbell(world, "dumbbell", bodyOf());
        spinAboutZ(world, dumbbell);
        const [startX, , startZ] = worldCentreOf(world, dumbbell);
        runTicks(world, SPINNING_FALL_TICKS);
        const [x, y, z] = velocityAt(world, dumbbell), [centreX, , centreZ] = worldCentreOf(world, dumbbell);
        expect([x, z]).toEqual([0, 0]);
        expect(y).toBeCloseTo(-GRAVITY_UNITS_PER_SECOND_SQUARED * SPINNING_FALL_TICKS / TICKS_PER_SECOND, FLOAT_DIGITS);
        expect(Math.hypot(centreX - startX, centreZ - startZ)).toBeLessThan(CENTRE_DRIFT_TOLERANCE_UNITS);
    });

});

function largestMoveOver(world: World, entity: Entity, ticks: number): number {
    const start = positionAt(world, entity);
    let moved = 0;
    for (let tick = 0; tick < ticks; tick++) {
        world.step(STEP_MS);
        moved = Math.max(moved, length(positionAt(world, entity).map((value, k) => value - start[k])));
    }
    return moved;
}

describe("ContactSolverSystem float32 rotations", () => {
    for (const [name, rotation] of RESTING_TURNS) {
        test(`a box turned by ${name} resting on a static floor falls asleep, and with sleeping off does not creep over ${LONG_REST_TICKS} ticks`, () => {
            for (const sleepingEnabled of [WITH_SLEEPING, WITHOUT_SLEEPING]) {
                const world = newWorld(KEEP_Z, sleepingEnabled);
                spawnFloor(world, [bodyOf(BodyMotionType.Static)]);
                const crate = spawnRestingBox(world, "crate", 0, {rotation});
                runTicks(world, RESTING_SLEEP_TICKS);
                expect(isAsleep(world, crate)).toBe(sleepingEnabled);
                if (sleepingEnabled) continue;
                runTicks(world, SETTLE_TICKS);
                expect(largestMoveOver(world, crate, LONG_REST_TICKS)).toBeLessThan(CREEP_UNITS);
                expect(isAsleep(world, crate)).toBe(false);
            }
        });
    }
});
