import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {System} from "../core/system";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {AfterPhysicsSystemGroup} from "./afterPhysicsSystemGroup";
import {BodyMotionType} from "./bodyMotionType";
import {ColliderOwners} from "./colliderOwners";
import {PhysicsBody} from "./physicsBody";
import {PHYSICS_SYSTEM_GROUP_PRIORITY} from "./physicsPriorities";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";
import {PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const AFTER_PHYSICS_PRIORITY = PHYSICS_SYSTEM_GROUP_PRIORITY + 1;
const EVERYWHERE_UNITS = 1e6;
const STEP_MS = 100;

class OverlapReaction extends System {
    public hitsSeen = 0;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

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
    createSystems(world, RIGID_BODY_SYSTEMS);
    return world;
}

describe("PhysicsSystemGroup", () => {
    test("it sits in the root group, after translation and before rendering, and brings LocalToWorldSystem", () => {
        const world = newWorldWithPhysics();
        const group = world.tryGetSystem(PhysicsSystemGroup)!;
        const simulation = world.simulationSystemGroup!;
        expect(world.rootSystemGroup!.systems.includes(group)).toBe(true);
        expect(simulation.systems.includes(world.getOrCreateSystem(TranslationSystemGroup))).toBe(true);
        const root = world.rootSystemGroup!.systems;
        expect(root.indexOf(group)).toBeGreaterThan(root.indexOf(simulation));
        expect(root.indexOf(group)).toBeLessThan(root.indexOf(world.getOrCreateSystem(RenderingSystemGroup)));
        expect(world.tryGetSystem(LocalToWorldSystem)).toBeDefined();
    });

    test("a world without colliders or bodies never runs the physics systems", () => {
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

    test("a body with no collider starts it on an empty snapshot, and the last body stops it", () => {
        const world = newWorldWithPhysics();
        const body = world.entityManager.createEntity("body", [new LocalPosition(), new PhysicsBody(BodyMotionType.Static)]);
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(true);
        const physics = world.resources.get(PhysicsWorld);
        expect(physics.isCurrent()).toBe(true);
        expect(physics.overlapSphere(0, 0, 0, EVERYWHERE_UNITS)).toBe(0);
        expect(physics.pairs().pairCount).toBe(0);
        world.entityManager.destroyEntity(body);
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(false);
    });

    test("a dynamic body with no collider falls", () => {
        const world = newWorldWithPhysics();
        world.getOrCreateSystem(MotionSystem);
        const body = world.entityManager.createEntity("falling", [new LocalPosition(), new Velocity(), new PhysicsBody()]);
        world.step(STEP_MS);
        world.step(STEP_MS);
        expect(world.entityManager.getComponent<Velocity>(body, Velocity)!.yUnitsPerSecond).toBeLessThan(0);
        expect(Vec.y(world.entityManager.getComponent<LocalPosition>(body, LocalPosition)!.xyz)).toBeLessThan(0);
    });

    test("a game system ordered after it reads this tick's overlaps", () => {
        const world = newWorldWithPhysics();
        const reaction = world.getOrCreateSystem(OverlapReaction);
        world.entityManager.createEntity("sphere", [new LocalPosition(), new SphereCollider()]);
        world.step();
        expect(reaction.hitsSeen).toBe(1);
    });
});
