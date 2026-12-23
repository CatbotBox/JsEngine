import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {MS_PER_SECOND} from "../math/units";
import {ANGULAR_MOTION_SYSTEMS} from "../motion/angularMotionSystem";
import {AngularVelocity} from "../motion/angularVelocity";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {PhysicsCasts} from "../physics/physicsCasts";
import {PhysicsSettings} from "../physics/physicsSettings";
import {PHYSICS_SYSTEMS} from "../physics/physicsSystems";
import {PhysicsWorld} from "../physics/physicsWorld";
import {RIGID_BODY_SYSTEMS} from "../physics/rigidBodySystems";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {MemoryPlatform} from "./memoryPlatform";

export const TICKS_PER_SECOND = 60;
export const STEP_MS = MS_PER_SECOND / TICKS_PER_SECOND;
export const CLAMPED_STEP_MS = 100;

export class FixedStepMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return STEP_MS;
    }
}

export class ClampedMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return Math.min(super.stepMs(), CLAMPED_STEP_MS);
    }
}

export function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

export function newWorldWithRigidBodies(motion: SystemCtor<System> = MotionSystem, configureOrUndefined?: (settings: PhysicsSettings) => void): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(motion);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    configureOrUndefined?.(world.resources.getOrCreate(PhysicsSettings));
    return world;
}

export function physicsOf(world: World): PhysicsWorld {
    return world.resources.get(PhysicsWorld);
}

export function hitEntities(physics: PhysicsWorld, count: number): Entity[] {
    return Array.from(physics.hits.subarray(0, count), slot => physics.entityOf(slot));
}

class Caster extends System {
    public readonly casts = new PhysicsCasts(this);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    onUpdate(): void {
    }
}

export function casterIn(world: World): PhysicsCasts {
    return world.getOrCreateSystem(Caster).casts;
}

export function runTicks(world: World, ticks: number): void {
    for (let tick = 0; tick < ticks; tick++) world.step(STEP_MS);
}

export function velocityOf(x: number, y: number, z: number): Velocity {
    const velocity = new Velocity();
    velocity.xUnitsPerSecond = x;
    velocity.yUnitsPerSecond = y;
    velocity.zUnitsPerSecond = z;
    return velocity;
}

export function angularVelocityOf(x: number, y: number, z: number): AngularVelocity {
    const angular = new AngularVelocity();
    angular.xRadiansPerSecond = x;
    angular.yRadiansPerSecond = y;
    angular.zRadiansPerSecond = z;
    return angular;
}

export function positionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

export function rotationAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
}

export function worldPositionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld)!.position);
}

export function velocityAt(world: World, entity: Entity): number[] {
    const velocity = world.entityManager.getComponent<Velocity>(entity, Velocity)!;
    return [velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, velocity.zUnitsPerSecond];
}

export function angularVelocityAt(world: World, entity: Entity): number[] {
    const angular = world.entityManager.getComponent<AngularVelocity>(entity, AngularVelocity)!;
    return [angular.xRadiansPerSecond, angular.yRadiansPerSecond, angular.zRadiansPerSecond];
}
