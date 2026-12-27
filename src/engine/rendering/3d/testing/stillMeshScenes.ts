import {createSystems} from "../../../core";
import type {Entity, World} from "../../../core";
import {Vec} from "../../../math/types/vec";
import {ANGULAR_MOTION_SYSTEMS} from "../../../motion/angularMotionSystem";
import {AngularVelocity} from "../../../motion/angularVelocity";
import {MotionSystem} from "../../../motion/motionSystem";
import {Velocity} from "../../../motion/velocity";
import {BodyMotionType} from "../../../physics/bodyMotionType";
import {BoxCollider} from "../../../physics/boxCollider";
import {PhysicsBody} from "../../../physics/physicsBody";
import {PHYSICS_SYSTEMS} from "../../../physics/physicsSystems";
import {RIGID_BODY_SYSTEMS} from "../../../physics/rigidBodySystems";
import {Sleeping} from "../../../physics/sleeping";
import {PARTICLE_MESH_SYSTEMS, PARTICLE_SYSTEMS, ParticleEffect, ParticleLayer, ParticleRange, ParticleStart, ParticleSystem, particlesOf} from "../../../particles";
import {STEP_MS} from "../../../testing/physicsTestRig";
import {describe, expect, test} from "../../../testing/harness";
import {LocalPosition, LocalRotation, LocalToWorld} from "../../../translation";
import {SpriteImage} from "../../2d/spriteImage";
import {FrameRedraw} from "../../frameRedraw";
import type {RenderWalkCounter} from "../meshRenderStats";
import {createUnitCubeMesh} from "../meshAssetType";
import {Color} from "../../color";
import {RenderMesh} from "../renderMesh";
import {MESH_SCENE_CHANGES, MESH_SCENE_REPEATS, MeshScene} from "./meshScene";
import type {MeshSceneChange} from "./meshScene";

const SETTLE_STEPS = 3;
const STILL_STEPS = 10;
const FALLING_STEPS = 10;
const MOST_STEPS_TO_SLEEP = 600;
const NO_DRAWING = 0;
const FLOOR_RGB = Color.hex("#808080"), BOX_RGB = Color.hex("#996633");
const FLOOR_Y = -2, FLOOR_HALF_HEIGHT = 0.5, FLOOR_HALF_WIDTH = 10, BOXES_Z = 6;
const BOXES_Y = [-0.5, 0.8, 2.1];
const PUSH_UNITS_PER_SECOND = 3;

export interface StillMeshRig {
    readonly world: World;
    readonly camera: Entity;
    readonly passSettings: object;
    readonly walks: RenderWalkCounter;
    picture(): unknown;
}

function step({world}: StillMeshRig, count: number): void {
    for (let stepped = 0; stepped < count; stepped++) world.step(STEP_MS);
}

function drawingsDuring({walks}: StillMeshRig, act: () => void): number {
    const before = walks.walkCount;
    act();
    return walks.walkCount - before;
}

function redrawn(rig: StillMeshRig): unknown {
    rig.world.resources.getOrCreate(FrameRedraw).request();
    step(rig, 1);
    return rig.picture();
}

function box(world: World, name: string, y: number, body: PhysicsBody, halfWidth: number, rgb: Color): Entity {
    return world.entityManager.createEntity(name, [
        new RenderMesh(createUnitCubeMesh(), rgb), new LocalPosition(0, y, BOXES_Z), new LocalRotation(), new LocalToWorld(),
        new BoxCollider(halfWidth, FLOOR_HALF_HEIGHT, halfWidth), new Velocity(), new AngularVelocity(), body,
    ]);
}

export function describeStillMeshScenes(name: string, openRig: () => StillMeshRig, ownChanges: readonly MeshSceneChange[]): void {
    describe(name, () => {
        const settled = (): {readonly rig: StillMeshRig, readonly scene: MeshScene} => {
            const rig = openRig(), scene = new MeshScene(rig.world, rig.camera, rig.passSettings);
            step(rig, SETTLE_STEPS);
            return {rig, scene};
        };

        test("is drawn once", () => {
            const {rig} = settled();
            expect([rig.walks.walkCount, drawingsDuring(rig, () => step(rig, STILL_STEPS))]).toEqual([1, NO_DRAWING]);
        });

        for (const change of [...MESH_SCENE_CHANGES, ...ownChanges]) {
            test(`is drawn again, and rightly, when ${change.name}`, () => {
                const {rig, scene} = settled();
                change.apply(scene);
                expect(drawingsDuring(rig, () => step(rig, 1))).toBe(1);
                step(rig, SETTLE_STEPS);
                expect(drawingsDuring(rig, () => step(rig, STILL_STEPS))).toBe(NO_DRAWING);
                const shown = rig.picture();
                expect(redrawn(rig)).toEqual(shown);
            });
        }

        for (const repeat of MESH_SCENE_REPEATS) {
            test(`is not drawn again when ${repeat.name}`, () => {
                const {rig, scene} = settled();
                repeat.apply(scene);
                expect(drawingsDuring(rig, () => step(rig, 1))).toBe(NO_DRAWING);
            });
        }

        test("is drawn while a mesh particle moves, once more when the last one ends, and not while it hangs still or none is left", () => {
            const rig = openRig(), {world} = rig, mesh = createUnitCubeMesh(), start = Object.assign(new ParticleStart(), {speedUnitsPerSecond: new ParticleRange(PUSH_UNITS_PER_SECOND)});
            createSystems(world, [...PARTICLE_SYSTEMS, ...PARTICLE_MESH_SYSTEMS]);
            new MeshScene(world, rig.camera, rig.passSettings);
            step(rig, SETTLE_STEPS);
            const without = rig.picture(), layer = Object.assign(new ParticleLayer(), {mesh, start, lifetimeMs: new ParticleRange(FALLING_STEPS * STEP_MS)});
            particlesOf(world).burst(Object.assign(new ParticleEffect(), {layers: [layer]}), 0, 1, BOXES_Z);
            expect(drawingsDuring(rig, () => step(rig, SETTLE_STEPS))).toBe(SETTLE_STEPS);
            world.tryGetSystem(ParticleSystem)!.enabled = false;
            step(rig, 1);
            const held = rig.picture();
            expect(drawingsDuring(rig, () => step(rig, STILL_STEPS))).toBe(NO_DRAWING);
            expect([redrawn(rig), JSON.stringify(held) === JSON.stringify(without)]).toEqual([held, false]);
            world.tryGetSystem(ParticleSystem)!.enabled = true;
            expect(drawingsDuring(rig, () => step(rig, FALLING_STEPS))).toBeGreaterThan(FALLING_STEPS - SETTLE_STEPS - 1);
            expect([particlesOf(world).aliveCount(), rig.picture()]).toEqual([0, without]);
            expect(drawingsDuring(rig, () => step(rig, STILL_STEPS))).toBe(NO_DRAWING);
        });

        test("is not drawn again for particles that are no meshes", () => {
            const {rig} = settled(), layers = [Object.assign(new ParticleLayer(), {image: SpriteImage.solid(1, 1, BOX_RGB)})];
            createSystems(rig.world, [...PARTICLE_SYSTEMS, ...PARTICLE_MESH_SYSTEMS]);
            particlesOf(rig.world).burst(Object.assign(new ParticleEffect(), {layers}), 0, 0);
            expect([drawingsDuring(rig, () => step(rig, SETTLE_STEPS)), particlesOf(rig.world).aliveCount()]).toEqual([NO_DRAWING, 1]);
        });

        test("is drawn while boxes fall, not once they sleep, and again when one is pushed", () => {
            const rig = openRig(), {world} = rig;
            createSystems(world, [MotionSystem, ...ANGULAR_MOTION_SYSTEMS, ...PHYSICS_SYSTEMS, ...RIGID_BODY_SYSTEMS]);
            new MeshScene(world, rig.camera, rig.passSettings);
            box(world, "floor", FLOOR_Y, Object.assign(new PhysicsBody(), {motionType: BodyMotionType.Static}), FLOOR_HALF_WIDTH, FLOOR_RGB);
            const boxes = BOXES_Y.map((y, index) => box(world, `box ${index}`, y, new PhysicsBody(), FLOOR_HALF_HEIGHT, BOX_RGB));
            expect(drawingsDuring(rig, () => step(rig, FALLING_STEPS))).toBe(FALLING_STEPS);
            let steps = 0;
            while (steps < MOST_STEPS_TO_SLEEP && !boxes.every(entity => world.entityManager.hasComponent(entity, Sleeping))) {
                step(rig, 1);
                steps++;
            }
            expect(steps).toBeLessThan(MOST_STEPS_TO_SLEEP);
            step(rig, SETTLE_STEPS);
            expect(drawingsDuring(rig, () => step(rig, STILL_STEPS))).toBe(NO_DRAWING);
            const shown = rig.picture();
            expect(redrawn(rig)).toEqual(shown);
            const top = boxes[boxes.length - 1], before = Vec.x(world.entityManager.getComponent<LocalPosition>(top, LocalPosition)!.xyz);
            world.entityManager.getComponent<Velocity>(top, Velocity)!.xUnitsPerSecond = PUSH_UNITS_PER_SECOND;
            expect(drawingsDuring(rig, () => step(rig, FALLING_STEPS))).toBeGreaterThan(FALLING_STEPS - SETTLE_STEPS);
            expect(Vec.x(world.entityManager.getComponent<LocalPosition>(top, LocalPosition)!.xyz)).toBeGreaterThan(before);
        });
    });
}
