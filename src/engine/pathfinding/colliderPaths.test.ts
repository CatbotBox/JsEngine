import {createSystems} from "../core/createSystems";
import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {Velocity} from "../motion/velocity";
import {AABBCollider} from "../physics/aabbCollider";
import {BodyMotionType} from "../physics/bodyMotionType";
import {BoxCollider} from "../physics/boxCollider";
import {PhysicsBody} from "../physics/physicsBody";
import {PhysicsSystemGroup} from "../physics/physicsSystemGroup";
import {SphereCollider} from "../physics/sphereCollider";
import {Trigger} from "../physics/trigger";
import {describe, expect, test} from "../testing/harness";
import {newWorldWithRigidBodies, runTicks} from "../testing/physicsTestRig";
import {LocalPosition, LocalRotation, LocalToWorld} from "../translation";
import {COLLIDER_PATH_SYSTEMS} from "./colliderPathSystem";
import {PathColliders} from "./pathColliders";
import {PathGrid} from "./pathGrid";

const RADIUS = 0.4;
const SIZE = 12;
const WALL_HALF = 4;

interface Yard {
    readonly world: World;
    readonly grid: PathGrid;
    readonly pieces: readonly Entity[];
}

function yardOf(...walls: readonly Component[][]): Yard {
    const world = newWorldWithRigidBodies(undefined, settings => Object.assign(settings, {ignoreZ: true, gravityUnitsPerSecondSquared: Vec.alloc3(0, 0)}));
    createSystems(world, COLLIDER_PATH_SYSTEMS);
    const pieces = walls.map(components => world.entityManager.createEntity("wall", [new LocalToWorld(), ...components])), entity = world.entityManager.createEntity("grid", [new LocalPosition(), new LocalToWorld(), new PathGrid(), Object.assign(new PathColliders(), {widthUnits: SIZE, heightUnits: SIZE})]);
    runTicks(world, 1);
    return {world, grid: world.entityManager.getComponent<PathGrid>(entity, PathGrid)!, pieces};
}

function goesStraight(grid: PathGrid, fromX: number, fromY: number, toX: number, toY: number): boolean {
    const into = {x: 0, y: 0};
    return grid.waypointToward(fromX, fromY, toX, toY, RADIUS, into) && into.x === toX && into.y === toY;
}

function bodyOf(motionType: BodyMotionType): PhysicsBody {
    return Object.assign(new PhysicsBody(), {motionType});
}

describe("paths over colliders", () => {
    test("what stands still is walked round, what moves or only listens is not", () => {
        const wall = (): AABBCollider => new AABBCollider(0.5, WALL_HALF, 0.5), blocks = (...components: Component[]): boolean => !goesStraight(yardOf([new LocalPosition(), wall(), ...components]).grid, -3.5, 0.5, 3.5, 0.5);
        expect([blocks(), blocks(bodyOf(BodyMotionType.Static)), blocks(bodyOf(BodyMotionType.Dynamic), new Velocity()), blocks(new Trigger())]).toEqual([true, true, false, false]);
    });

    test("a ball and a turned wall block where they are, not where their bounds reach", () => {
        const eighthTurn = new LocalRotation(0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8));
        const {grid: slope} = yardOf([new LocalPosition(), eighthTurn, new BoxCollider(WALL_HALF, 0.25, 0.5)]), {grid: ball} = yardOf([new LocalPosition(), new SphereCollider(2.5)]);
        expect([goesStraight(slope, -3.5, 3.5, 3.5, -3.5), goesStraight(slope, 1.5, -1.5, 2.5, -3.5), goesStraight(slope, -2.5, 2.5, 0.5, 3.5)]).toEqual([false, true, true]);
        expect([goesStraight(ball, -3.5, 0.5, 3.5, 0.5), goesStraight(ball, 2.5, -4.5, 4.5, -2.5)]).toEqual([false, true]);
    });

    test("walls stay while physics stands still", () => {
        const {world, grid} = yardOf([new LocalPosition(), new AABBCollider(0.5, WALL_HALF, 0.5)]);
        world.getOrCreateSystem(PhysicsSystemGroup).enabled = false;
        runTicks(world, 1);
        expect(goesStraight(grid, -3.5, 0.5, 3.5, 0.5)).toBe(false);
    });

    test("a wall that is gone or moved opens the way in the next step", () => {
        const {world, grid, pieces: [long, short]} = yardOf([new LocalPosition(), new AABBCollider(0.5, SIZE, 0.5)], [new LocalPosition(2, 0), new AABBCollider(0.5, 1, 0.5)]), into = {x: 0, y: 0};
        expect(grid.waypointToward(-3.5, 0.5, 3.5, 0.5, RADIUS, into)).toBe(false);
        world.entityManager.destroyEntity(long);
        runTicks(world, 1);
        expect([grid.waypointToward(-3.5, 0.5, 3.5, 0.5, RADIUS, into), into.x < 3.5]).toEqual([true, true]);
        world.entityManager.getComponent<LocalPosition>(short, LocalPosition)!.y = 5;
        runTicks(world, 1);
        expect(goesStraight(grid, -3.5, 0.5, 3.5, 0.5)).toBe(true);
    });
});
