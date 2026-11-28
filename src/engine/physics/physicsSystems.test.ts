import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {BodyMembershipSystem} from "./bodyMembershipSystem";
import {BroadphaseSystem} from "./broadphaseSystem";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {VelocityIntegrationSystem} from "./velocityIntegrationSystem";

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

describe("PHYSICS_SYSTEMS", () => {
    test("a new World has no physics systems and no translation systems", () => {
        const world = newWorld();
        world.step();
        expect(PHYSICS_SYSTEMS.filter(system => world.hasSystem(system))).toEqual([]);
        expect(world.hasSystem(TranslationSystemGroup) || world.hasSystem(LocalToWorldSystem)).toBe(false);
    });

    test("creating them puts membership, gather, broadphase and velocity integration in the physics group, in that order", () => {
        const world = newWorld();
        createSystems(world, PHYSICS_SYSTEMS);
        expect(world.tryGetSystem(PhysicsSystemGroup)!.systems.map(system => system.constructor)).toEqual([BodyMembershipSystem, ColliderGatherSystem, BroadphaseSystem, VelocityIntegrationSystem]);
    });
});
