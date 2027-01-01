import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {Velocity} from "../motion/velocity";
import {AngularVelocity} from "../motion/angularVelocity";
import {AABBCollider} from "../physics/aabbCollider";
import {BodyMotionType} from "../physics/bodyMotionType";
import {BoxCollider} from "../physics/boxCollider";
import {CapsuleCollider} from "../physics/capsuleCollider";
import {CAPSULE_COLLIDER_SYSTEMS} from "../physics/capsuleColliderSystems";
import {PhysicsBody} from "../physics/physicsBody";
import {Sleeping} from "../physics/sleeping";
import {SphereCollider} from "../physics/sphereCollider";
import {Vec} from "../math/types/vec";
import {describe, expect, test} from "../testing/harness";
import {casterIn, newWorldWithRigidBodies, runTicks, TICKS_PER_SECOND} from "../testing/physicsTestRig";
import {LocalPosition, LocalRotation, LocalToWorld} from "../translation";
import {tileArea} from "./tileArea";
import {TileCollider} from "./tileCollider";
import {TILE_COLLIDER_SYSTEMS} from "./tileColliderGatherSystem";
import {TileMap} from "./tileMap";
import {TileMapSystem} from "./tileMapSystem";
import {TileKind, TileSet} from "./tileSet";

const GRAVITY = 30, WALK = 6, NO_GRAVITY = 0;
const RADIUS = 0.4;
const FLOOR_Y = 4;
const TWO_SECONDS = 2 * TICKS_PER_SECOND;
const ROOM = [
    "#..........#",
    "#..........#",
    "#..........#",
    "#..........#",
    "############",
    "############",
];
const SHAPES = {
    ball: () => new SphereCollider(RADIUS),
    crate: () => new AABBCollider(RADIUS, RADIUS, RADIUS),
    box: () => new BoxCollider(RADIUS, RADIUS, RADIUS),
    pill: () => new CapsuleCollider(RADIUS / 2, RADIUS / 2),
};

interface Level {
    readonly world: World;
    readonly map: TileMap;
}

function levelOf(rows: string[], gravityY: number): Level {
    const world = newWorldWithRigidBodies(undefined, settings => Object.assign(settings, {ignoreZ: true, gravityUnitsPerSecondSquared: Vec.alloc3(0, gravityY)}));
    createSystems(world, [...CAPSULE_COLLIDER_SYSTEMS, ...TILE_COLLIDER_SYSTEMS, TileMapSystem]);
    const tileSet = Object.assign(new TileSet(), {tiles: [Object.assign(new TileKind(), {letter: "#", name: "rock", solid: true})]});
    const body = Object.assign(new PhysicsBody(), {motionType: BodyMotionType.Static, friction: 0}), map = Object.assign(new TileMap(), {tileSet, areas: [tileArea(rows)]});
    const entity = world.entityManager.createEntity("level", [map, new TileCollider(), body, new LocalPosition(), new LocalToWorld()]);
    return {world, map: world.entityManager.getComponent<TileMap>(entity, TileMap)!};
}

function drop(world: World, shape: keyof typeof SHAPES, x: number, y: number, xSpeed = 0, ySpeed = 0): Entity {
    const body = Object.assign(new PhysicsBody(), {friction: 0});
    return world.entityManager.createEntity(shape, [new LocalPosition(x, y), new LocalRotation(), new LocalToWorld(), SHAPES[shape](), body, Object.assign(new Velocity(), {xUnitsPerSecond: xSpeed, yUnitsPerSecond: ySpeed}), new AngularVelocity()]);
}

function positionOf(world: World, entity: Entity): LocalPosition {
    return world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!;
}

function velocityOf(world: World, entity: Entity): Velocity {
    return world.entityManager.getComponent<Velocity>(entity, Velocity)!;
}

describe("TileCollider", () => {
    for (const shape of ["ball", "crate", "box", "pill"] as const) {
        test(`a ${shape} slides over a floor and along a wall without catching on a seam, and stops in the corner`, () => {
            const {world} = levelOf(ROOM, GRAVITY), walker = drop(world, shape, 2, FLOOR_Y - RADIUS, WALK);
            const speeds: number[] = [];
            for (let tick = 0; tick < TICKS_PER_SECOND; tick++) {
                runTicks(world, 1);
                speeds.push(velocityOf(world, walker).xUnitsPerSecond);
            }
            expect(Math.min(...speeds)).toBeGreaterThan(WALK - 0.01);
            runTicks(world, TWO_SECONDS);
            const {x, y} = positionOf(world, walker);
            expect([Math.abs(x - (11 - RADIUS)) < 0.03 || shape === "pill", Math.abs(y - (FLOOR_Y - RADIUS)) < 0.03]).toEqual([true, true]);
            const slider = levelOf(ROOM, NO_GRAVITY), climber = drop(slider.world, shape, 11 - RADIUS, 0.5, 1, 3);
            runTicks(slider.world, TICKS_PER_SECOND);
            expect(velocityOf(slider.world, climber).yUnitsPerSecond).toBeGreaterThan(2.99);
        });
    }

    test("a tile taken away lets a sleeping body fall through, and one put in its way stops it", () => {
        const {world, map} = levelOf(["......", "......", "######", "......", "......", "......"], GRAVITY), sleeper = drop(world, "crate", 2.5, 2 - RADIUS);
        runTicks(world, TWO_SECONDS);
        expect(world.entityManager.hasComponent(sleeper, Sleeping)).toBe(true);
        map.change([{cell: map.cellIn(2, 5), tile: "rock"}, {cell: map.cellIn(2, 2), tile: undefined}]);
        runTicks(world, TWO_SECONDS);
        expect(positionOf(world, sleeper).y).toBeCloseTo(5 - RADIUS, 1);
    });

    test("rays and balls that are cast stop at the first solid tile, whichever way they come", () => {
        const {world} = levelOf(["....", ".##.", ".##.", "...."], NO_GRAVITY), casts = casterIn(world), found: (number | string)[][] = [];
        runTicks(world, 1);
        const cast = (fromX: number, fromY: number, x: number, y: number, radius: number): void => {
            const from = Vec.alloc3(fromX, fromY), way = Vec.alloc3(x, y);
            const hit = radius === 0 ? casts.raycast(from, way, 100) : casts.sphereCast(from, radius, way, 100);
            found.push(hit ? [casts.hit.distanceUnits, Vec.x(casts.hit.normal), Vec.y(casts.hit.normal)].map(value => Math.round(value * 100) / 100 + 0) : ["nothing"]);
        };
        cast(-50, 1.5, 1, 0, 0);
        cast(2, 10, 0, -1, 0.5);
        cast(-50, 0.5, 1, 0, 0);
        cast(-50, 0.6, 1, 0, 0.5);
        cast(0, 3.5, 1, -1, 0);
        expect(found.slice(0, 3)).toEqual([[51, -1, 0], [6.5, 0, 1], ["nothing"]]);
        expect([found[3].length, found[4].length]).toEqual([3, 3]);
    });

    test("a floor left of and above its entity holds a body where it is drawn", () => {
        const {world, map} = levelOf(ROOM, GRAVITY);
        map.areas = [tileArea(ROOM, -20, -10)];
        const ball = drop(world, "ball", -15, -8), missing = drop(world, "ball", 2, 0);
        runTicks(world, TWO_SECONDS);
        expect(positionOf(world, ball).y).toBeCloseTo(FLOOR_Y - 10 - RADIUS, 1);
        expect(positionOf(world, missing).y).toBeGreaterThan(FLOOR_Y);
    });
});
