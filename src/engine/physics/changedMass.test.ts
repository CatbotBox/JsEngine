import {describe, expect, test} from "../testing/harness";
import {newWorldWithRigidBodies} from "../testing/physicsTestRig";
import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {AngularVelocity} from "../motion/angularVelocity";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {Sleeping} from "./sleeping";

const CRATES = 3;
const SHIFT_PER_CRATE_UNITS = 0.2;
const FLOOR_HALF_EXTENT_UNITS = 50;
const SETTLE_TICKS = 90;
const FALL_ASLEEP_TICKS = 300;
const WATCHED_TICKS = 120;
const NEVER_SLEEPS_SECONDS = 1e9;
const TINY_MASS = 0.00001;
const HEAVY_MASS = 100000;
const CALM_UNITS = 0.05;
const CALM_UNITS_PER_SECOND = 0.5;

interface Stack {
    readonly world: World;
    readonly crates: readonly Entity[];
}

function stackOfCrates(secondsToSleepOrUndefined?: number): Stack {
    const world = newWorldWithRigidBodies(), entities = world.entityManager;
    if (secondsToSleepOrUndefined !== undefined) world.resources.getOrCreate(PhysicsSettings).secondsToSleep = secondsToSleepOrUndefined;
    const floor = new BoxCollider();
    floor.halfExtentX = floor.halfExtentZ = FLOOR_HALF_EXTENT_UNITS;
    entities.createEntity("floor", [new LocalPosition(0, -0.5, 0), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static), floor]);
    const crates = Array.from({length: CRATES}, (_, i) => entities.createEntity(`crate ${i}`, [
        new LocalPosition(i * SHIFT_PER_CRATE_UNITS, 0.5 + i, 0), new LocalToWorld(), new PhysicsBody(), new BoxCollider(), new Velocity(), new AngularVelocity(),
    ]));
    return {world, crates};
}

function bodyOf({world, crates}: Stack, crate: number): PhysicsBody {
    return world.entityManager.getComponent<PhysicsBody>(crates[crate], PhysicsBody)!;
}

function setEveryMass(stack: Stack, mass: number): void {
    for (let crate = 0; crate < CRATES; crate++) bodyOf(stack, crate).mass = mass;
}

function placesOf({world, crates}: Stack): number[][] {
    return crates.map(crate => {
        const {x, y, z} = world.entityManager.getComponent<LocalPosition>(crate, LocalPosition)!;
        return [x, y, z];
    });
}

function step({world}: Stack, ticks: number): void {
    for (let tick = 0; tick < ticks; tick++) world.step();
}

function farthestMoveIn(stack: Stack, ticks: number): number {
    const start = placesOf(stack);
    let farthest = 0;
    for (let tick = 0; tick < ticks; tick++) {
        stack.world.step();
        placesOf(stack).forEach((place, crate) => farthest = Math.max(farthest, Math.hypot(...place.map((value, axis) => value - start[crate][axis]))));
    }
    return farthest;
}

function fastestOf({world, crates}: Stack): number {
    return Math.max(...crates.map(crate => {
        const velocity = world.entityManager.getComponent<Velocity>(crate, Velocity)!;
        return Math.hypot(velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, velocity.zUnitsPerSecond);
    }));
}

function sleepersOf({world, crates}: Stack): number {
    return crates.filter(crate => world.entityManager.hasComponent(crate, Sleeping)).length;
}

describe("a mass that changes while bodies touch", () => {
    for (const [before, after] of [[1, TINY_MASS], [1, HEAVY_MASS], [TINY_MASS, 1]]) test(`an awake stack stays where it is when its masses go from ${before} to ${after}`, () => {
        const stack = stackOfCrates(NEVER_SLEEPS_SECONDS);
        setEveryMass(stack, before);
        step(stack, SETTLE_TICKS);
        setEveryMass(stack, after);
        expect(farthestMoveIn(stack, WATCHED_TICKS)).toBeLessThan(CALM_UNITS);
    });

    for (let crate = 0; crate < CRATES; crate++) test(`crate ${crate} of an awake stack isn't thrown when it alone gets a tiny mass`, () => {
        const stack = stackOfCrates(NEVER_SLEEPS_SECONDS);
        step(stack, SETTLE_TICKS);
        bodyOf(stack, crate).mass = TINY_MASS;
        step(stack, 1);
        expect(fastestOf(stack)).toBeLessThan(CALM_UNITS_PER_SECOND);
    });

    for (const motionType of [BodyMotionType.Kinematic, BodyMotionType.Static]) test(`a body held as ${BodyMotionType[motionType]} and let go stays in its stack`, () => {
        const stack = stackOfCrates(NEVER_SLEEPS_SECONDS);
        step(stack, SETTLE_TICKS);
        bodyOf(stack, 1).motionType = motionType;
        expect(farthestMoveIn(stack, WATCHED_TICKS)).toBeLessThan(CALM_UNITS);
        bodyOf(stack, 1).motionType = BodyMotionType.Dynamic;
        setEveryMass(stack, TINY_MASS);
        expect(farthestMoveIn(stack, WATCHED_TICKS)).toBeLessThan(CALM_UNITS);
    });

    test("a sleeping stack wakes, settles and sleeps again", () => {
        const stack = stackOfCrates();
        step(stack, FALL_ASLEEP_TICKS);
        expect(sleepersOf(stack)).toBe(CRATES);
        setEveryMass(stack, TINY_MASS);
        expect(farthestMoveIn(stack, 2)).toBeLessThan(CALM_UNITS);
        expect(sleepersOf(stack)).toBe(0);
        expect(farthestMoveIn(stack, FALL_ASLEEP_TICKS)).toBeLessThan(CALM_UNITS);
        expect(sleepersOf(stack)).toBe(CRATES);
    });
});
