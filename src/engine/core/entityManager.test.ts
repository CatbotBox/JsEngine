import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {EntityManager} from "./entityManager";
import type {EntityArchetype} from "./entityArchetype";
import {Position, Tag, Velocity} from "./coreTestFixtures";

class RequiresTag extends Component {
    static readonly requires = [Tag];
}

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("EntityManager: lifecycle", () => {
    test("a created entity exists, is enabled, and owns no components", () => {
        const e = em.createEntity("a");
        expect(em.exists(e)).toBe(true);
        expect(em.isEnabled(e)).toBe(true);
        expect(em.hasComponent(e, Position)).toBe(false);
        expect(em.getComponent(e, Position)).toBeUndefined();
    });

    test("destroyEntity removes it from the world", () => {
        const e = em.createEntity();
        em.destroyEntity(e);
        expect(em.exists(e)).toBe(false);
    });

    test("addComponent moves the entity to a new archetype and keeps its data", () => {
        const e = em.createEntity();
        const before = world.archetypes.getOrCreate([]) as EntityArchetype;

        em.addComponent(e, new Position(3, 4));
        expect(em.hasComponent(e, Position)).toBe(true);
        expect(em.getComponent<Position>(e, Position)!.x).toBe(3);

        em.addComponent(e, new Velocity(1, 2));
        expect(em.hasComponent(e, Position)).toBe(true);
        expect(em.hasComponent(e, Velocity)).toBe(true);
        expect(em.getComponent<Position>(e, Position)!.y).toBe(4);
        expect(before.entityCountIncludingDisabled).toBe(0);
    });

    test("removeComponent drops just that component", () => {
        const e = em.createEntity();
        em.addComponent(e, new Position(1, 1));
        em.addComponent(e, new Velocity(9, 9));

        em.removeComponent(e, Velocity);
        expect(em.hasComponent(e, Velocity)).toBe(false);
        expect(em.hasComponent(e, Position)).toBe(true);
        expect(em.getComponent<Position>(e, Position)!.x).toBe(1);
    });

    test("removing a component the entity lacks is a no-op", () => {
        const e = em.createEntity();
        em.addComponent(e, new Position());
        em.removeComponent(e, Velocity);
        expect(em.hasComponent(e, Position)).toBe(true);
    });

    test("QUIRK: adding a duplicate component is ignored, not an error", () => {
        const e = em.createEntity();
        em.addComponent(e, new Position(1, 1));
        em.addComponent(e, new Position(7, 7));
        expect(em.getComponent<Position>(e, Position)!.x).toBe(1);
    });

    test("setComponent replaces the stored instance in place", () => {
        const e = em.createEntity();
        em.addComponent(e, new Position(1, 1));
        em.setComponent(e, new Position(5, 6));
        expect(em.getComponent<Position>(e, Position)!.x).toBe(5);
    });

    test("Component.requires attaches its companions on add", () => {
        const e = em.createEntity();
        em.addComponent(e, new RequiresTag());
        expect(em.hasComponent(e, Tag)).toBe(true);
    });

    test("enable/disable round-trips", () => {
        const e = em.createEntity();
        em.addComponent(e, new Position());
        em.setEnabledState(e, false);
        expect(em.isEnabled(e)).toBe(false);
        em.setEnabledState(e, true);
        expect(em.isEnabled(e)).toBe(true);
    });
});
