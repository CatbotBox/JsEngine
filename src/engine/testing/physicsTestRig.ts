import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {MS_PER_SECOND} from "../math/units";
import {AngularVelocity} from "../motion/angularVelocity";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {PHYSICS_SYSTEMS} from "../physics/physicsSystems";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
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
