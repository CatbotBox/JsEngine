import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {NetworkRoles} from "../core/networkRoles";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {AngularVelocity} from "../motion/angularVelocity";
import {MovedByGameCode} from "../motion/externallyMoved";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {PredictedGhost} from "./predictedGhost";
import {PredictedMotionSystem} from "./predictedMotionSystem";
import {MS_PER_SECOND} from "../math/units";

const STEPS_PER_SECOND = 4;
const STEP_MS = MS_PER_SECOND / STEPS_PER_SECOND;
const STEPS = 4;
const ORIGIN = [0, 0, 0];
const DRIFT_UNITS_PER_SECOND = 2;
const SPIN_RADIANS_PER_SECOND = 1;
const IDENTITY_ROTATION = [0, 0, 0, 1];

function driftingVelocity(): Velocity {
    const velocity = new Velocity();
    velocity.xUnitsPerSecond = DRIFT_UNITS_PER_SECOND;
    return velocity;
}

function spinningVelocity(): AngularVelocity {
    const angular = new AngularVelocity();
    angular.zRadiansPerSecond = SPIN_RADIANS_PER_SECOND;
    return angular;
}

function positionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function rotationAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
}

describe("PredictedMotionSystem", () => {
    test("moves and turns predicted ghosts by their velocities, except those moved by game code", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, [PredictedMotionSystem], NetworkRoles.Client);
        const entities = world.entityManager;
        const drifting = entities.createEntity("drifting", [new PredictedGhost(), new LocalPosition(), new LocalRotation(), driftingVelocity(), spinningVelocity()]);
        const scripted = entities.createEntity("scripted", [new PredictedGhost(), new LocalPosition(), new LocalRotation(), driftingVelocity(), spinningVelocity(),
            new MovedByGameCode()]);
        for (let step = 0; step < STEPS; step++) world.step(STEP_MS);
        expect(positionAt(world, drifting)).toEqual([DRIFT_UNITS_PER_SECOND * STEPS * STEP_MS / MS_PER_SECOND, 0, 0]);
        expect(rotationAt(world, drifting)).not.toEqual(IDENTITY_ROTATION);
        expect([positionAt(world, scripted), rotationAt(world, scripted)]).toEqual([ORIGIN, IDENTITY_ROTATION]);
    });
});
