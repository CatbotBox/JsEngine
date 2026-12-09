import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import type {ReadonlyVec3} from "../math/types/vec";
import {ANGULAR_MOTION_SYSTEMS} from "../motion/angularMotionSystem";
import {AngularVelocity} from "../motion/angularVelocity";
import {MotionSystem} from "../motion/motionSystem";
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
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {PositionIntegrationSystem} from "./positionIntegrationSystem";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";
import {Sleeping} from "./sleeping";
import {INERTIA_STRIDE, INERTIA_XX} from "./solver/bodyInertia";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";
import {VelocityIntegrationSystem} from "./velocityIntegrationSystem";
import {MS_PER_SECOND} from "../math/units";

const TICKS_PER_SECOND = 60;
const STEP_MS = MS_PER_SECOND / TICKS_PER_SECOND;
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
const STACK_SETTLE_TICKS = 300;
const STACK_REST_MOVE_UNITS = 1e-4;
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
const OUT_OF_PLANE_UNITS_PER_SECOND = 2, OUT_OF_PLANE_RADIANS_PER_SECOND = 1e-3;
const QUARTER_TURN_RADIANS = Math.PI / 2;
const TILT_X_RADIANS = 0.5, TILT_Z_RADIANS = 0.6;
const DETERMINISM_TICKS = 300;
const KEEP_Z = false, IGNORE_Z = true;
const WITH_SLEEPING = true, WITHOUT_SLEEPING = false;
const NEVER_SLEEPS = false;
const NEVER_ASLEEP = -1;
const STACK_SLEEP_TICKS = 120, RESTING_SLEEP_TICKS = 60, FALL_CHECK_TICKS = 10;
const TICKS_TO_SLEEP = Math.round(new PhysicsSettings().secondsToSleep * TICKS_PER_SECOND);
const SLEEPING_STACKS: readonly (readonly [number, boolean])[] = [[STACK_LEVELS, KEEP_Z], [TALL_STACK_LEVELS, KEEP_Z], [STACK_LEVELS, IGNORE_Z], [TALL_STACK_LEVELS, IGNORE_Z]];
const MIDDLE_LEVEL = 2;
const DROPPED_BOX_MANIFOLDS = 1;
const SIDE_BY_SIDE_X = 2;
const LIFT_UNITS = 1, FLOOR_DROP_UNITS = 0.5;
const WALL_START_X = -1.5, WALL_HALF_X = 0.25, WALL_HALF_Y = 0.4, WALL_HALF_Z = 1, WALL_CLEARANCE_UNITS = 0.2;
const WALL_SPEED_UNITS_PER_SECOND = 1, WALL_APPROACH_TICKS = 30, WALL_PUSH_TICKS = 90;
const WITH_SPIN = true, WITHOUT_SPIN = false;
const X_AXIS = Vec.alloc3(1, 0, 0), Z_AXIS = Vec.alloc3(0, 0, 1);
const UNIT_Y = 1;
const AXIS_X_ROW = 0, AXIS_Y_ROW = 1;
const ONE_TICK = 1, TWO_TICKS = 2;
const BLOCK_HALF_UNITS = 0.5, BLOCK_OVERLAP_UNITS = 0.1, BLOCK_GAP_UNITS = 0.2;
const CORNER_OFFSET_UNITS = 0.9;
const PUSH_OUT_TOLERANCE_UNITS = 1e-3;
const WALL_STEP_UNITS = WALL_SPEED_UNITS_PER_SECOND / TICKS_PER_SECOND;
const TAGGED_STACK_LEVELS = 3, BOTTOM_LEVEL = 0, TAGGED_MIDDLE_LEVEL = 1;
const REMOVED_LEVELS: readonly (readonly [string, number])[] = [["bottom", BOTTOM_LEVEL], ["middle", TAGGED_MIDDLE_LEVEL]];
const BELL_ARM_UNITS = 1, BIG_BELL_RADIUS_UNITS = 0.5, SMALL_BELL_RADIUS_UNITS = 0.25;
const DUMBBELL_CENTRE_X_UNITS = BELL_ARM_UNITS * (BIG_BELL_RADIUS_UNITS ** 3 - SMALL_BELL_RADIUS_UNITS ** 3) / (BIG_BELL_RADIUS_UNITS ** 3 + SMALL_BELL_RADIUS_UNITS ** 3);
const DUMBBELL_CENTRE: readonly number[] = [DUMBBELL_CENTRE_X_UNITS, 0, 0];
const DUMBBELL_HEIGHT_UNITS = 0;
const SPIN_RADIANS_PER_SECOND = 2;
const FREE_SPIN_TICKS = 120, WOKEN_SPIN_TICKS = 60, SPINNING_FALL_TICKS = 30;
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

class FixedStepMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return STEP_MS;
    }
}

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
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(FixedStepMotionSystem);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    if (ignoreZ) world.resources.getOrCreate(PhysicsSettings).ignoreZ = IGNORE_Z;
    if (!sleepingEnabled) world.resources.getOrCreate(PhysicsSettings).sleepingEnabled = WITHOUT_SLEEPING;
    return world;
}

function run(world: World, ticks: number): void {
    for (let tick = 0; tick < ticks; tick++) world.step(STEP_MS);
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

function positionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function rotationAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
}

function velocityAt(world: World, entity: Entity): number[] {
    const velocity = velocityOf(world, entity);
    return [velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, velocity.zUnitsPerSecond];
}

function angularAt(world: World, entity: Entity): number[] {
    const angular = angularOf(world, entity);
    return [angular.xRadiansPerSecond, angular.yRadiansPerSecond, angular.zRadiansPerSecond];
}

function length(values: readonly number[]): number {
    return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
}

function speedOf(world: World, entity: Entity): number {
    return length(velocityAt(world, entity));
}

function spinOf(world: World, entity: Entity): number {
    return length(angularAt(world, entity));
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
    test("it runs in the physics group right after velocity integration and right before position integration, which is last", () => {
        const world = newWorld(), solver = world.tryGetSystem(ContactSolverSystem)!;
        const systems = world.tryGetSystem(PhysicsSystemGroup)!.systems;
        expect(systems.slice(-3).map(system => system.constructor)).toEqual([VelocityIntegrationSystem, solver.constructor, PositionIntegrationSystem]);
    });

    test("a box dropped onto a body-less floor comes to rest inside the slop and stays at rest", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0);
        run(world, SETTLE_TICKS);
        expect(Math.abs(bottomOf(world, crate) - (FLOOR_TOP_Y - SLOP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS);
        expect(speedOf(world, crate)).toBeLessThan(REST_SPEED_UNITS_PER_SECOND);
        expect(spinOf(world, crate)).toBeLessThan(REST_SPEED_UNITS_PER_SECOND);
        const settled = positionAt(world, crate);
        let fastest = 0, fastestSpin = 0;
        for (let tick = 0; tick < STAY_TICKS; tick++) {
            world.step(STEP_MS);
            fastest = Math.max(fastest, speedOf(world, crate));
            fastestSpin = Math.max(fastestSpin, spinOf(world, crate));
        }
        expect([fastest < REST_SPEED_UNITS_PER_SECOND, fastestSpin < REST_SPEED_UNITS_PER_SECOND]).toEqual([true, true]);
        positionAt(world, crate).forEach((value, k) => expect(Math.abs(value - settled[k])).toBeLessThan(CREEP_UNITS));
    });

    test("a tilted box with AngularVelocity tumbles and settles flat on a face", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const tilt = then(turnAbout(X_AXIS, TILT_X_RADIANS), turnAbout(Z_AXIS, TILT_Z_RADIANS));
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {rotation: tilt});
        expect(mostUprightAxisDegrees(rotationAt(world, crate))).toBeGreaterThan(FLAT_TOLERANCE_DEGREES);
        run(world, TUMBLE_SETTLE_TICKS);
        expect(mostUprightAxisDegrees(rotationAt(world, crate))).toBeLessThan(FLAT_TOLERANCE_DEGREES);
        expect([speedOf(world, crate) < REST_SPEED_UNITS_PER_SECOND, spinOf(world, crate) < REST_SPEED_UNITS_PER_SECOND]).toEqual([true, true]);
    });

    test("the same tilted box without AngularVelocity keeps its rotation and rests on a corner", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const tilt = then(turnAbout(X_AXIS, TILT_X_RADIANS), turnAbout(Z_AXIS, TILT_Z_RADIANS));
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {rotation: tilt, spin: WITHOUT_SPIN});
        const start = rotationAt(world, crate);
        run(world, SETTLE_TICKS);
        expect(rotationAt(world, crate)).toEqual(start);
        expect(speedOf(world, crate)).toBeLessThan(REST_SPEED_UNITS_PER_SECOND);
        expect(positionAt(world, crate)[AXIS_Y_ROW]).toBeGreaterThan(FLOOR_TOP_Y + HALF_UNIT);
    });

    test("a staggered stack of five boxes comes to rest and stays put", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const top = topOf(spawnStaggeredStack(world, STACK_LEVELS));
        run(world, STACK_SETTLE_TICKS);
        const settled = positionAt(world, top);
        let moved = 0;
        for (let tick = 0; tick < STAY_TICKS; tick++) {
            world.step(STEP_MS);
            moved = Math.max(moved, length(positionAt(world, top).map((value, k) => value - settled[k])));
        }
        expect(moved).toBeLessThan(STACK_REST_MOVE_UNITS);
        expectEveryJointWithinSlops(world, top, STACK_LEVELS);
    });

    test("a staggered stack of ten boxes stays standing for 600 ticks", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const top = topOf(spawnStaggeredStack(world, TALL_STACK_LEVELS));
        expect(topLeanOver(world, top, STACK_TICKS)).toBeLessThan(STACK_LEAN_TOLERANCE_UNITS);
        expectEveryJointWithinSlops(world, top, TALL_STACK_LEVELS);
    });

    test("a staggered stack of twenty boxes stays standing for 600 ticks", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const top = topOf(spawnStaggeredStack(world, TOWER_LEVELS));
        expect(topLeanOver(world, top, STACK_TICKS)).toBeLessThan(STACK_LEAN_TOLERANCE_UNITS);
        expectEveryJointWithinSlops(world, top, TOWER_LEVELS);
    });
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

function expectEveryJointWithinSlops(world: World, top: Entity, levels: number): void {
    const sunk = FLOOR_TOP_Y + (2 * levels - 1) * HALF_UNIT - positionAt(world, top)[AXIS_Y_ROW];
    expect([sunk >= 0, sunk <= levels * JOINT_DEPTH_SLOPS * SLOP_UNITS]).toEqual([true, true]);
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
        run(world, ONE_TICK);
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
        run(world, ONE_TICK);
        velocityOf(world, crate).xUnitsPerSecond = SLIDE_SPEED_UNITS_PER_SECOND;
        run(world, SLIDE_TICKS);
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
        run(world, COLLISION_TICKS);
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

    test("a kinematic platform moving up lifts a resting box and keeps its own velocity", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING), platform = spawnPlatform(world);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0);
        run(world, SETTLE_TICKS);
        const restingY = positionAt(world, crate)[AXIS_Y_ROW];
        velocityOf(world, platform).yUnitsPerSecond = PLATFORM_LIFT_UNITS_PER_SECOND;
        run(world, LIFT_TICKS);
        expect(velocityAt(world, platform)).toEqual([0, PLATFORM_LIFT_UNITS_PER_SECOND, 0]);
        const lifted = positionAt(world, crate)[AXIS_Y_ROW] - restingY;
        expect(Math.abs(lifted - PLATFORM_LIFT_UNITS_PER_SECOND * LIFT_TICKS / TICKS_PER_SECOND)).toBeLessThan(LIFT_TOLERANCE_UNITS);
    });

    test("a static body is never moved", () => {
        const world = newWorld(), floor = spawnFloor(world, [new Velocity(), bodyOf(BodyMotionType.Static)]);
        const start = positionAt(world, floor);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0);
        run(world, SETTLE_TICKS);
        expect(bottomOf(world, crate)).toBeGreaterThan(FLOOR_TOP_Y - SLOP_UNITS - REST_DEPTH_TOLERANCE_UNITS);
        expect([positionAt(world, floor), velocityAt(world, floor)]).toEqual([start, [0, 0, 0]]);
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
            expect([velocityAt(world, crate), angularAt(world, crate)]).toEqual([velocityAt(world, reference), angularAt(world, reference)]);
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
        run(world, SETTLE_TICKS);
        expect([speedOf(world, root) < REST_SPEED_UNITS_PER_SECOND, spinOf(world, root) < REST_SPEED_UNITS_PER_SECOND]).toEqual([true, true]);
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
        expect(() => run(world, TWO_TICKS)).toThrow(`body "loose" (entity ${root}) has colliders but no LocalToWorld`);
    });
});

describe("ContactSolverSystem under ignoreZ", () => {
    test("a 2D box turned about z lands and settles flat on a 2D floor", () => {
        const world = newWorld(IGNORE_Z, WITHOUT_SLEEPING);
        spawnFloor(world, [], 0);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {halfZ: 0, rotation: turnAbout(Z_AXIS, PLANAR_TURN_RADIANS)});
        run(world, TUMBLE_SETTLE_TICKS);
        const [, , qz, qw] = rotationAt(world, crate), angle = 2 * Math.atan2(qz, qw);
        const fromQuarter = Math.abs(angle - Math.round(angle / QUARTER_TURN_RADIANS) * QUARTER_TURN_RADIANS);
        expect(fromQuarter * DEGREES_PER_HALF_TURN / Math.PI).toBeLessThan(FLAT_TOLERANCE_DEGREES);
        expect([speedOf(world, crate) < REST_SPEED_UNITS_PER_SECOND, spinOf(world, crate) < REST_SPEED_UNITS_PER_SECOND]).toEqual([true, true]);
    });

    test("a staggered 2D stack of ten boxes stays standing for 600 ticks", () => {
        const world = newWorld(IGNORE_Z, WITHOUT_SLEEPING);
        spawnFloor(world, [], FLAT_HALF_Z);
        const top = topOf(spawnStaggeredStack(world, TALL_STACK_LEVELS, FLAT_HALF_Z));
        expect(topLeanOver(world, top, STACK_TICKS)).toBeLessThan(STACK_LEAN_TOLERANCE_UNITS);
        expectEveryJointWithinSlops(world, top, TALL_STACK_LEVELS);
    });

    test("a staggered 2D stack of twenty boxes stays standing for 600 ticks", () => {
        const world = newWorld(IGNORE_Z, WITHOUT_SLEEPING);
        spawnFloor(world, [], FLAT_HALF_Z);
        const top = topOf(spawnStaggeredStack(world, TOWER_LEVELS, FLAT_HALF_Z));
        expect(topLeanOver(world, top, STACK_TICKS)).toBeLessThan(STACK_LEAN_TOLERANCE_UNITS);
        expectEveryJointWithinSlops(world, top, TOWER_LEVELS);
    });

    test("the solver leaves a nonzero z velocity and x/y angular velocity exactly unchanged", () => {
        const world = newWorld(IGNORE_Z);
        spawnFloor(world, [], 0);
        const crate = spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {halfZ: 0, rotation: turnAbout(Z_AXIS, PLANAR_TURN_RADIANS)});
        velocityOf(world, crate).zUnitsPerSecond = OUT_OF_PLANE_UNITS_PER_SECOND;
        angularOf(world, crate).xRadiansPerSecond = OUT_OF_PLANE_RADIANS_PER_SECOND;
        angularOf(world, crate).yRadiansPerSecond = -OUT_OF_PLANE_RADIANS_PER_SECOND;
        let touched = false;
        for (let tick = 0; tick < SETTLE_TICKS; tick++) {
            world.step(STEP_MS);
            if (world.tryGetSystem(ContactSolverSystem)!.solver.contacts.count > 0) touched = true;
            expect(Object.is(velocityOf(world, crate).zUnitsPerSecond, OUT_OF_PLANE_UNITS_PER_SECOND)).toBe(true);
            expect(Object.is(angularOf(world, crate).xRadiansPerSecond, OUT_OF_PLANE_RADIANS_PER_SECOND)).toBe(true);
            expect(Object.is(angularOf(world, crate).yRadiansPerSecond, -OUT_OF_PLANE_RADIANS_PER_SECOND)).toBe(true);
        }
        expect(touched).toBe(true);
    });
});

describe("ContactSolverSystem contact events and determinism", () => {
    test("a box resting on the floor neither exits nor re-enters its floor contact over 300 ticks", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING), events = world.getOrCreateSystem(CrateContacts);
        spawnFloor(world);
        spawnBox(world, "crate", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {tags: [new Crate()]});
        run(world, SETTLE_TICKS);
        const enteredBefore = events.entered, exitedBefore = events.exited;
        let alwaysTouching = true;
        for (let tick = 0; tick < STAY_TICKS; tick++) {
            world.step(STEP_MS);
            if (events.stayed !== 1) alwaysTouching = false;
        }
        expect([enteredBefore, exitedBefore, events.entered - enteredBefore, events.exited - exitedBefore, alwaysTouching]).toEqual([1, 0, 0, 0, true]);
    });

    test("running the same scene twice gives bitwise-identical positions and rotations", () => {
        const scene = (): number[][] => {
            const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
            spawnFloor(world);
            const tilt = then(turnAbout(X_AXIS, TILT_X_RADIANS), turnAbout(Z_AXIS, TILT_Z_RADIANS));
            const crates = [spawnBox(world, "tilted", 0, FLOOR_TOP_Y + DROP_GAP_UNITS + HALF_UNIT, 0, {rotation: tilt}),
                ...Array.from({length: STACK_LEVELS}, (_, level) => spawnBox(world, `crate ${level}`, 3, FLOOR_TOP_Y + HALF_UNIT + level * (2 * HALF_UNIT + STACK_GAP_UNITS) + STACK_GAP_UNITS, 0))];
            run(world, DETERMINISM_TICKS);
            return crates.flatMap(crate => [positionAt(world, crate), rotationAt(world, crate)]);
        };
        expect(scene()).toEqual(scene());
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
    return entities.flatMap(entity => [...positionAt(world, entity), ...rotationAt(world, entity), ...velocityAt(world, entity), ...angularAt(world, entity)]);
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

function spawnPlatform(world: World): Entity {
    return world.entityManager.createEntity("platform", [new LocalPosition(0, FLOOR_TOP_Y - PLATFORM_HALF_Y, 0), new LocalToWorld(),
        new BoxCollider(PLATFORM_HALF_X, PLATFORM_HALF_Y, PLATFORM_HALF_X), new Velocity(), bodyOf(BodyMotionType.Kinematic)]);
}

describe("ContactSolverSystem sleeping", () => {
    for (const [levels, ignoreZ] of SLEEPING_STACKS) {
        const plane = ignoreZ ? " 2D" : "";
        test(`a staggered${plane} stack of ${levels} boxes falls asleep within ${STACK_SLEEP_TICKS} ticks and then stays bitwise still`, () => {
            const world = newWorld(ignoreZ);
            spawnFloor(world, [], ignoreZ ? FLAT_HALF_Z : FLOOR_HALF_UNITS);
            const stack = spawnStaggeredStack(world, levels, ignoreZ ? FLAT_HALF_Z : HALF_UNIT);
            expect(ticksUntilAsleep(world, stack, STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
            const asleep = motionStateOf(world, stack);
            expect(stack.flatMap(box => [...velocityAt(world, box), ...angularAt(world, box)]).every(speed => speed === 0)).toBe(true);
            run(world, STAY_TICKS);
            expect([motionStateOf(world, stack), stack.every(box => isAsleep(world, box))]).toEqual([asleep, true]);
        });
    }

    test("a box dropped onto a sleeping stack wakes every box in the stack, and the stack falls asleep again with it", () => {
        const world = newWorld();
        spawnFloor(world);
        const stack = spawnStaggeredStack(world, STACK_LEVELS);
        expect(ticksUntilAsleep(world, stack, STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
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

    test("writing Velocity on a sleeping box wakes it and it slides", () => {
        const world = newWorld();
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const startX = positionAt(world, crate)[AXIS_X_ROW];
        velocityOf(world, crate).xUnitsPerSecond = SLIDE_SPEED_UNITS_PER_SECOND;
        run(world, ONE_TICK);
        const movedX = positionAt(world, crate)[AXIS_X_ROW];
        expect([isAsleep(world, crate), movedX > startX]).toEqual([false, true]);
        run(world, FALL_CHECK_TICKS);
        expect(positionAt(world, crate)[AXIS_X_ROW]).toBeGreaterThan(movedX);
    });

    test("moving a sleeping box by its LocalPosition wakes it and it falls back onto the floor", () => {
        const world = newWorld();
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        world.entityManager.getComponent<LocalPosition>(crate, LocalPosition)!.y += LIFT_UNITS;
        run(world, ONE_TICK);
        expect(isAsleep(world, crate)).toBe(false);
        run(world, SETTLE_TICKS);
        expect(Math.abs(bottomOf(world, crate) - (FLOOR_TOP_Y - SLOP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS);
    });

    test("despawning the body-less floor under sleeping boxes wakes them and they fall", () => {
        const world = newWorld(), floor = spawnFloor(world);
        const crates = [spawnRestingBox(world, "left", -SIDE_BY_SIDE_X), spawnRestingBox(world, "right", SIDE_BY_SIDE_X)];
        expect(ticksUntilAsleep(world, crates, RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const restingY = positionAt(world, crates[0])[AXIS_Y_ROW];
        world.entityManager.destroyEntity(floor);
        run(world, FALL_CHECK_TICKS);
        expect(crates.map(crate => [isAsleep(world, crate), positionAt(world, crate)[AXIS_Y_ROW] < restingY])).toEqual([[false, true], [false, true]]);
    });

    test("lowering the body-less floor under sleeping boxes wakes them and they fall onto it", () => {
        const world = newWorld(), floor = spawnFloor(world);
        const crates = [spawnRestingBox(world, "left", -SIDE_BY_SIDE_X), spawnRestingBox(world, "right", SIDE_BY_SIDE_X)];
        expect(ticksUntilAsleep(world, crates, RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const restingY = positionAt(world, crates[0])[AXIS_Y_ROW];
        world.entityManager.getComponent<LocalPosition>(floor, LocalPosition)!.y -= FLOOR_DROP_UNITS;
        run(world, ONE_TICK);
        expect(crates.map(crate => isAsleep(world, crate))).toEqual([false, false]);
        run(world, SETTLE_TICKS);
        crates.forEach(crate => expect(Math.abs(positionAt(world, crate)[AXIS_Y_ROW] - (restingY - FLOOR_DROP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS));
    });

    test("a kinematic platform that starts lifting wakes the sleeping box on it and lifts it", () => {
        const world = newWorld(), platform = spawnPlatform(world);
        const crate = spawnRestingBox(world, "crate", 0);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const restingY = positionAt(world, crate)[AXIS_Y_ROW];
        velocityOf(world, platform).yUnitsPerSecond = PLATFORM_LIFT_UNITS_PER_SECOND;
        run(world, ONE_TICK);
        expect(isAsleep(world, crate)).toBe(false);
        run(world, LIFT_TICKS - ONE_TICK);
        const lifted = positionAt(world, crate)[AXIS_Y_ROW] - restingY;
        expect(Math.abs(lifted - PLATFORM_LIFT_UNITS_PER_SECOND * LIFT_TICKS / TICKS_PER_SECOND)).toBeLessThan(LIFT_TOLERANCE_UNITS);
    });

    test("a kinematic wall moving into a sleeping box wakes it only on contact and then pushes it", () => {
        const world = newWorld();
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0);
        const wall = world.entityManager.createEntity("wall", [new LocalPosition(WALL_START_X, FLOOR_TOP_Y + WALL_CLEARANCE_UNITS + WALL_HALF_Y, 0), new LocalToWorld(),
            new BoxCollider(WALL_HALF_X, WALL_HALF_Y, WALL_HALF_Z), new Velocity(), bodyOf(BodyMotionType.Kinematic)]);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const startX = positionAt(world, crate)[AXIS_X_ROW];
        velocityOf(world, wall).xUnitsPerSecond = WALL_SPEED_UNITS_PER_SECOND;
        run(world, WALL_APPROACH_TICKS);
        expect([isAsleep(world, crate), positionAt(world, crate)[AXIS_X_ROW]]).toEqual([true, startX]);
        run(world, WALL_PUSH_TICKS);
        expect([isAsleep(world, crate), positionAt(world, crate)[AXIS_X_ROW] > startX]).toEqual([false, true]);
    });

    test("a body-less collider spawned overlapping a sleeping box wakes it and the box gets pushed out", () => {
        const world = newWorld();
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const [startX, crateY] = positionAt(world, crate);
        const blockMinX = startX + HALF_UNIT - BLOCK_OVERLAP_UNITS;
        spawnCollider(world, "block", blockMinX + BLOCK_HALF_UNITS, crateY, new AABBCollider(BLOCK_HALF_UNITS, BLOCK_HALF_UNITS, BLOCK_HALF_UNITS));
        run(world, ONE_TICK);
        expect(isAsleep(world, crate)).toBe(false);
        run(world, SETTLE_TICKS);
        const crateMaxX = positionAt(world, crate)[AXIS_X_ROW] + HALF_UNIT;
        expect(crateMaxX - blockMinX).toBeLessThan(SLOP_UNITS + PUSH_OUT_TOLERANCE_UNITS);
    });

    test("colliders spawned near a sleeping box but not touching it leave it asleep, whether or not their bounds overlap it", () => {
        const world = newWorld();
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const asleep = motionStateOf(world, [crate]), [crateX, crateY] = positionAt(world, crate);
        spawnCollider(world, "apart", crateX - HALF_UNIT - BLOCK_GAP_UNITS - BLOCK_HALF_UNITS, crateY, new AABBCollider(BLOCK_HALF_UNITS, BLOCK_HALF_UNITS, BLOCK_HALF_UNITS));
        spawnCollider(world, "corner", crateX + CORNER_OFFSET_UNITS, crateY + CORNER_OFFSET_UNITS, new SphereCollider(SPHERE_RADIUS_UNITS));
        expect(anyWokeWithin(world, [crate], STAY_TICKS)).toBe(false);
        expect(motionStateOf(world, [crate])).toEqual(asleep);
    });

    test("a still kinematic body spawned into a sleeping box wakes it", () => {
        const world = newWorld();
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const [crateX, crateY] = positionAt(world, crate);
        world.entityManager.createEntity("kinematic", [new LocalPosition(crateX + HALF_UNIT - BLOCK_OVERLAP_UNITS + BLOCK_HALF_UNITS, crateY, 0), new LocalToWorld(),
            new BoxCollider(BLOCK_HALF_UNITS, BLOCK_HALF_UNITS, BLOCK_HALF_UNITS), new Velocity(), bodyOf(BodyMotionType.Kinematic)]);
        run(world, ONE_TICK);
        expect(isAsleep(world, crate)).toBe(false);
    });

    test("a Trigger collider spawned into a sleeping box leaves it asleep", () => {
        const world = newWorld();
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0);
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const asleep = motionStateOf(world, [crate]), [crateX, crateY] = positionAt(world, crate);
        spawnCollider(world, "trigger", crateX, crateY, new AABBCollider(TRIGGER_HALF_UNITS, TRIGGER_HALF_UNITS, TRIGGER_HALF_UNITS), [new Trigger()]);
        expect(anyWokeWithin(world, [crate], STAY_TICKS)).toBe(false);
        expect(motionStateOf(world, [crate])).toEqual(asleep);
    });

    test("a body-less wall slid by its LocalPosition into a sleeping box wakes it only on contact and then pushes it", () => {
        const world = newWorld();
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0);
        const wall = spawnCollider(world, "wall", WALL_START_X, FLOOR_TOP_Y + WALL_CLEARANCE_UNITS + WALL_HALF_Y, new AABBCollider(WALL_HALF_X, WALL_HALF_Y, WALL_HALF_Z));
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const startX = positionAt(world, crate)[AXIS_X_ROW], wallPosition = world.entityManager.getComponent<LocalPosition>(wall, LocalPosition)!;
        const slide = (ticks: number): void => {
            for (let tick = 0; tick < ticks; tick++) {
                wallPosition.x += WALL_STEP_UNITS;
                world.step(STEP_MS);
            }
        };
        slide(WALL_APPROACH_TICKS);
        expect([isAsleep(world, crate), positionAt(world, crate)[AXIS_X_ROW]]).toEqual([true, startX]);
        slide(WALL_PUSH_TICKS);
        expect([isAsleep(world, crate), positionAt(world, crate)[AXIS_X_ROW] > startX]).toEqual([false, true]);
    });

    test("a stack spawned with every box tagged Sleeping at its resting positions stays put", () => {
        const world = newWorld();
        spawnFloor(world);
        const stack = spawnTaggedRestingStack(world);
        const spawned = motionStateOf(world, stack);
        expect(anyWokeWithin(world, stack, STAY_TICKS)).toBe(false);
        expect(motionStateOf(world, stack)).toEqual(spawned);
    });

    for (const [name, removed] of REMOVED_LEVELS) {
        test(`despawning the ${name} box of a stack spawned tagged Sleeping makes every box above it fall`, () => {
            const world = newWorld();
            spawnFloor(world);
            const stack = spawnTaggedRestingStack(world);
            run(world, ONE_TICK);
            const above = stack.slice(removed + 1), restingY = above.map(box => positionAt(world, box)[AXIS_Y_ROW]);
            world.entityManager.destroyEntity(stack[removed]);
            run(world, TWO_TICKS);
            expect(above.map(box => isAsleep(world, box))).toEqual(above.map(() => false));
            run(world, FALL_CHECK_TICKS);
            expect(above.map((box, k) => positionAt(world, box)[AXIS_Y_ROW] < restingY[k])).toEqual(above.map(() => true));
        });
    }

    test("a body with canSleep false never gets the Sleeping tag, and neither does a box resting on it", () => {
        const world = newWorld();
        spawnFloor(world);
        const insomniac = spawnRestingBox(world, "insomniac", 0, {body: bodyWith(body => body.canSleep = NEVER_SLEEPS)});
        const onTop = spawnBox(world, "on top", 0, FLOOR_TOP_Y + 3 * HALF_UNIT - 2 * SLOP_UNITS, 0);
        expect(anyFellAsleepWithin(world, [insomniac, onTop], STACK_SLEEP_TICKS)).toBe(false);
    });

    test("with sleepingEnabled false no body ever gets the Sleeping tag", () => {
        const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
        spawnFloor(world);
        const boxes = [spawnRestingBox(world, "resting", SIDE_BY_SIDE_X), ...spawnStaggeredStack(world, STACK_LEVELS)];
        expect(anyFellAsleepWithin(world, boxes, STACK_SLEEP_TICKS)).toBe(false);
    });

    test("removing the Sleeping tag from one box of a sleeping stack wakes the whole stack", () => {
        const world = newWorld();
        spawnFloor(world);
        const stack = spawnStaggeredStack(world, STACK_LEVELS);
        expect(ticksUntilAsleep(world, stack, STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        world.entityManager.removeComponent(stack[MIDDLE_LEVEL], Sleeping);
        expect(anyFellAsleepWithin(world, stack, TICKS_TO_SLEEP - ONE_TICK)).toBe(false);
        expect(ticksUntilAsleep(world, stack, STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
    });

    test("setting canSleep false on one box of a sleeping stack wakes the whole stack and keeps it awake", () => {
        const world = newWorld();
        spawnFloor(world);
        const stack = spawnStaggeredStack(world, STACK_LEVELS);
        expect(ticksUntilAsleep(world, stack, STACK_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        world.entityManager.getComponent<PhysicsBody>(stack[MIDDLE_LEVEL], PhysicsBody)!.canSleep = NEVER_SLEEPS;
        expect(anyFellAsleepWithin(world, stack, STACK_SLEEP_TICKS)).toBe(false);
    });

    test("a free-falling box never falls asleep", () => {
        const world = newWorld();
        const faller = spawnBox(world, "faller", 0, FALL_START_Y, 0);
        expect(anyFellAsleepWithin(world, [faller], STACK_SLEEP_TICKS)).toBe(false);
    });

    test("a still box with no contacts and no gravity falls asleep once it has been still for secondsToSleep", () => {
        const world = newWorld();
        const floater = spawnBox(world, "floater", 0, FALL_START_Y, 0, {body: bodyWith(body => body.gravityFactor = NO_GRAVITY)});
        const tick = ticksUntilAsleep(world, [floater], RESTING_SLEEP_TICKS);
        expect([tick >= TICKS_TO_SLEEP, tick <= TICKS_TO_SLEEP + ONE_TICK]).toEqual([true, true]);
    });

    test("removing the Sleeping tag from a floating box restarts its still time", () => {
        const world = newWorld();
        const floater = spawnBox(world, "floater", 0, FALL_START_Y, 0, {body: bodyWith(body => body.gravityFactor = NO_GRAVITY)});
        expect(ticksUntilAsleep(world, [floater], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        world.entityManager.removeComponent(floater, Sleeping);
        expect(anyFellAsleepWithin(world, [floater], TICKS_TO_SLEEP - TWO_TICKS)).toBe(false);
        expect(ticksUntilAsleep(world, [floater], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
    });

    test("a box that takes the slot of a despawned sleeping box does not start asleep", () => {
        const world = newWorld();
        spawnFloor(world);
        const sleeper = spawnRestingBox(world, "sleeper", 0);
        expect(ticksUntilAsleep(world, [sleeper], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const slot = slotOf(world, sleeper);
        world.entityManager.destroyEntity(sleeper);
        run(world, ONE_TICK);
        const fresh = spawnRestingBox(world, "fresh", 0);
        const fellAsleepEarly = anyFellAsleepWithin(world, [fresh], TICKS_TO_SLEEP - TWO_TICKS);
        expect([slotOf(world, fresh), fellAsleepEarly]).toEqual([slot, false]);
        expect(ticksUntilAsleep(world, [fresh], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
    });

    test("a box that takes the slot of a despawned box that was nearly asleep starts its still time from zero", () => {
        const world = newWorld();
        spawnFloor(world);
        const resting = spawnRestingBox(world, "resting", 0);
        expect(anyFellAsleepWithin(world, [resting], TICKS_TO_SLEEP - TWO_TICKS)).toBe(false);
        const slot = slotOf(world, resting);
        world.entityManager.destroyEntity(resting);
        run(world, ONE_TICK);
        const fresh = spawnRestingBox(world, "fresh", 0);
        const fellAsleepEarly = anyFellAsleepWithin(world, [fresh], TICKS_TO_SLEEP - TWO_TICKS);
        expect([slotOf(world, fresh), fellAsleepEarly]).toEqual([slot, false]);
    });

    test("a box spawned with the Sleeping tag hangs where it is until a falling box hits it", () => {
        const world = newWorld();
        spawnFloor(world);
        const hanging = spawnBox(world, "hanging", 0, FALL_START_Y, 0, {tags: [new Sleeping()]});
        const start = positionAt(world, hanging);
        run(world, RESTING_SLEEP_TICKS);
        expect([positionAt(world, hanging), isAsleep(world, hanging)]).toEqual([start, true]);
        spawnBox(world, "falling", 0, FALL_START_Y + 2 * HALF_UNIT + DROP_GAP_UNITS, 0);
        run(world, SETTLE_TICKS);
        expect(positionAt(world, hanging)[AXIS_Y_ROW]).toBeLessThan(start[AXIS_Y_ROW] - DROP_GAP_UNITS);
    });

    test("a sleeping box keeps reporting its floor contact as stayed", () => {
        const world = newWorld(), events = world.getOrCreateSystem(CrateContacts);
        spawnFloor(world);
        const crate = spawnRestingBox(world, "crate", 0, {tags: [new Crate()]});
        expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
        const entered = events.entered;
        let alwaysTouching = true, alwaysAsleep = true;
        for (let tick = 0; tick < STAY_TICKS; tick++) {
            world.step(STEP_MS);
            if (events.stayed !== 1) alwaysTouching = false;
            if (!isAsleep(world, crate)) alwaysAsleep = false;
        }
        expect([entered, events.entered, events.exited, alwaysTouching, alwaysAsleep]).toEqual([1, 1, 0, true, true]);
    });

    test("running a scene that falls asleep and wakes twice gives bitwise-identical positions, rotations and velocities", () => {
        const scene = (): {slept: boolean, woke: boolean, state: number[]} => {
            const world = newWorld();
            spawnFloor(world);
            const stack = spawnStaggeredStack(world, STACK_LEVELS);
            run(world, STACK_SLEEP_TICKS);
            const slept = stack.every(box => isAsleep(world, box));
            const dropped = spawnBox(world, "dropped", 0, positionAt(world, topOf(stack))[AXIS_Y_ROW] + 2 * HALF_UNIT + DROP_GAP_UNITS, 0, {rotation: turnAbout(Z_AXIS, PLANAR_TURN_RADIANS)});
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
    test("an unequal dumbbell spinning without gravity keeps its centre of mass still while its origin circles it", () => {
        const world = newWorld(), dumbbell = spawnDumbbell(world, "dumbbell", bodyWith(body => body.gravityFactor = NO_GRAVITY));
        spinAboutZ(world, dumbbell);
        const start = positionAt(world, dumbbell);
        expect(largestCentreDrift(world, dumbbell, FREE_SPIN_TICKS)).toBeLessThan(CENTRE_DRIFT_TOLERANCE_UNITS);
        const origin = positionAt(world, dumbbell), centre = worldCentreOf(world, dumbbell);
        expect(length(origin.map((value, k) => value - centre[k]))).toBeCloseTo(DUMBBELL_CENTRE_X_UNITS, ARM_LENGTH_DIGITS);
        expect(length(origin.map((value, k) => value - start[k]))).toBeGreaterThan(DUMBBELL_CENTRE_X_UNITS);
    });

    test("a hammer whose origin is over a pedestal but whose centre of mass is past its edge tips off", () => {
        const world = newWorld(), hammer = spawnHammerOnPedestal(world, NARROW_PEDESTAL_HALF_X);
        const startY = positionAt(world, hammer)[AXIS_Y_ROW];
        run(world, TIP_TICKS);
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
        run(world, SPINNING_FALL_TICKS);
        const [x, y, z] = velocityAt(world, dumbbell), [centreX, , centreZ] = worldCentreOf(world, dumbbell);
        expect([x, z]).toEqual([0, 0]);
        expect(y).toBeCloseTo(-GRAVITY_UNITS_PER_SECOND_SQUARED * SPINNING_FALL_TICKS / TICKS_PER_SECOND, FLOAT_DIGITS);
        expect(Math.hypot(centreX - startX, centreZ - startZ)).toBeLessThan(CENTRE_DRIFT_TOLERANCE_UNITS);
    });

    test("an off-centre body spawned asleep turns about its centre of mass once it is woken", () => {
        const world = newWorld(), dumbbell = spawnDumbbell(world, "dumbbell", bodyWith(body => body.gravityFactor = NO_GRAVITY), [new Sleeping()]);
        run(world, TWO_TICKS);
        expect(isAsleep(world, dumbbell)).toBe(true);
        spinAboutZ(world, dumbbell);
        expect(largestCentreDrift(world, dumbbell, WOKEN_SPIN_TICKS)).toBeLessThan(CENTRE_DRIFT_TOLERANCE_UNITS);
        expect(isAsleep(world, dumbbell)).toBe(false);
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
        test(`a box turned by ${name} resting on a static floor falls asleep and stays bitwise still for ${LONG_REST_TICKS} ticks`, () => {
            const world = newWorld();
            spawnFloor(world, [bodyOf(BodyMotionType.Static)]);
            const crate = spawnRestingBox(world, "crate", 0, {rotation});
            expect(ticksUntilAsleep(world, [crate], RESTING_SLEEP_TICKS)).not.toBe(NEVER_ASLEEP);
            const asleep = motionStateOf(world, [crate]);
            run(world, LONG_REST_TICKS);
            expect([motionStateOf(world, [crate]), isAsleep(world, crate)]).toEqual([asleep, true]);
        });

        test(`with sleeping off, a box turned by ${name} resting on a static floor does not creep over ${LONG_REST_TICKS} ticks`, () => {
            const world = newWorld(KEEP_Z, WITHOUT_SLEEPING);
            spawnFloor(world, [bodyOf(BodyMotionType.Static)]);
            const crate = spawnRestingBox(world, "crate", 0, {rotation});
            run(world, SETTLE_TICKS);
            expect(largestMoveOver(world, crate, LONG_REST_TICKS)).toBeLessThan(CREEP_UNITS);
        });
    }
});
