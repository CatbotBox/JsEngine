import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {System} from "../core/system";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {RENDERING_SYSTEM_GROUP_PRIORITY} from "../rendering/renderingSystemGroupPriority";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {ColliderOwners} from "./colliderOwners";
import {PHYSICS_SYSTEM_GROUP_PRIORITY} from "./physicsPriorities";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const AFTER_PHYSICS_PRIORITY = PHYSICS_SYSTEM_GROUP_PRIORITY + 1;

class OverlapReaction extends System {
    public hitsSeen = 0;

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
        this.hitsSeen = this.world.resources.getOrCreate(PhysicsWorld).overlapSphere(0, 0, 0, 1);
    }
}

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

describe("PhysicsSystemGroup", () => {
    test("it sits in the root group, after translation and before rendering, and brings LocalToWorldSystem", () => {
        const world = newWorldWithPhysics();
        const group = world.tryGetSystem(PhysicsSystemGroup)!;
        expect(world.rootSystemGroup!.systems.includes(group)).toBe(true);
        expect(group.priority()).toBeGreaterThan(world.getOrCreateSystem(TranslationSystemGroup).priority());
        expect(group.priority()).toBeLessThan(RENDERING_SYSTEM_GROUP_PRIORITY);
        expect(world.tryGetSystem(LocalToWorldSystem)).toBeDefined();
    });

    test("a world without colliders never runs the physics systems", () => {
        const world = newWorldWithPhysics();
        world.step();
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(false);
        expect(world.resources.tryGet(PhysicsWorld)).toBeUndefined();
        expect(world.resources.tryGet(ColliderOwners)).toBeUndefined();
    });

    test("the first collider starts it and the last one stops it", () => {
        const world = newWorldWithPhysics();
        const collider = world.entityManager.createEntity("sphere", [new LocalPosition(), new SphereCollider()]);
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(true);
        expect(world.resources.tryGet(PhysicsWorld)).toBeDefined();
        world.entityManager.destroyEntity(collider);
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(false);
    });

    test("a game system ordered after it reads this tick's overlaps", () => {
        const world = newWorldWithPhysics();
        const reaction = world.getOrCreateSystem(OverlapReaction);
        world.entityManager.createEntity("sphere", [new LocalPosition(), new SphereCollider()]);
        world.step();
        expect(reaction.hitsSeen).toBe(1);
    });
});
