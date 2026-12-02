import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import type {EntityManager} from "./entityManager";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {Position, STEP_MS} from "./coreTestFixtures";


let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("World", () => {
    test("systems yields every system the world holds", () => {
        const commandBufferSystem = world.getOrCreateSystem(EntityCommandBufferSystem);
        const systems = [...world.systems()];
        expect(systems.length).toBe(world.systemCount);
        expect(systems.length).toBeGreaterThan(1);
        expect(systems.includes(commandBufferSystem)).toBe(true);
        expect(systems.includes(world.rootSystemGroup!)).toBe(true);
    });
});

describe("World.stop during an update", () => {
    test("a root-group system that stops the world lets world.step finish without running later systems", () => {
        let laterUpdates = 0;
        const stopperCtor = class extends System {
            onUpdate() {
                this.world.stop();
            }
        };
        const laterCtor = class extends System {
            private readonly positions = this.createEntityQuery([Position]);

            override updateAfter(): readonly SystemCtor<System>[] {
                return [stopperCtor];
            }

            protected override onCreate(): void {
                this.requireAnyForUpdate(this.positions);
            }

            onUpdate() {
                laterUpdates++;
                this.positions.hasEntity();
            }
        };
        world.createSystem(stopperCtor);
        world.createSystem(laterCtor);
        em.createEntity("p", [new Position()]);

        world.step(STEP_MS);

        expect(laterUpdates).toBe(0);
        expect(world.systemCount).toBe(0);
    });

    test("a group reading its own query after a child stopped the world finishes the step, then disposes the query", () => {
        const createListenersAtStart = world.archetypes.onCreateArchetype.listenerCount;
        let positionsAfterChildren: number | undefined;
        let siblingUpdates = 0;
        const groupCtor = class extends SystemGroup {
            public readonly positions = this.createEntityQuery([Position]);

            override onUpdate(): void {
                super.onUpdate();
                positionsAfterChildren = this.positions.enabledEntityCount();
            }
        };
        const stopperCtor = class extends System {
            override systemGroup() {
                return groupCtor;
            }

            onUpdate() {
                this.world.stop();
            }
        };
        const siblingCtor = class extends System {
            override systemGroup() {
                return groupCtor;
            }

            override updateAfter(): readonly SystemCtor<System>[] {
                return [stopperCtor];
            }

            protected override onCreate(): void {
                this.requireAllForUpdate([Position]);
            }

            onUpdate() {
                siblingUpdates++;
            }
        };
        world.createSystem(stopperCtor);
        world.createSystem(siblingCtor);
        const group = world.tryGetSystem(groupCtor)!;
        em.createEntity("p", [new Position()]);

        world.step(STEP_MS);

        expect(positionsAfterChildren).toBe(1);
        expect(siblingUpdates).toBe(0);
        expect(() => group.positions.hasEntity()).toThrow(/Position/);
        expect(world.archetypes.onCreateArchetype.listenerCount).toBe(createListenersAtStart);
    });
});
