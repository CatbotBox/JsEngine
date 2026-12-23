import {beforeEach, describe, expect, test} from "../testing/harness";
import type {World} from "./world";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {SystemGroup} from "./systemGroup";
import {FRAME_MS, loggedWorld, Position, probe} from "./runningListTestFixtures";

let world: World;
let log: string[];

beforeEach(() => {
    ({world, log} = loggedWorld());
});

describe("World", () => {
    test("systems yields every system the world holds", () => {
        const commandBufferSystem = world.getOrCreateSystem(EntityCommandBufferSystem);
        const systems = [...world.systems()];
        expect(systems.length).toBe(world.systemCount);
        expect([systems.includes(commandBufferSystem), systems.includes(world.rootSystemGroup!)]).toEqual([true, true]);
    });

    test("a system that stops the world lets the step finish without running later systems; its group may still read its own query, which is then disposed", () => {
        const createListenersAtStart = world.archetypes.onCreateArchetype.listenerCount;
        const groupCtor = class extends SystemGroup {
            public readonly positions = this.createEntityQuery([Position]);

            override onUpdate(): void {
                super.onUpdate();
                log.push(`${this.positions.enabledEntityCount()} positions`);
            }
        };
        const stopper = probe(log, "stopper", {group: () => groupCtor, run: current => current.stop()});
        world.createSystem(stopper);
        world.createSystem(probe(log, "sibling", {group: () => groupCtor, after: () => [stopper], all: [[Position]]}));
        world.createSystem(probe(log, "later", {after: () => [groupCtor], any: [[Position]]}));
        const group = world.tryGetSystem(groupCtor)!;
        world.entityManager.createEntity("p", [new Position()]);

        world.step(FRAME_MS);

        expect(log).toEqual(["stopper", "1 positions"]);
        expect(world.systemCount).toBe(0);
        expect(() => group.positions.hasEntity()).toThrow("Position");
        expect(world.archetypes.onCreateArchetype.listenerCount).toBe(createListenersAtStart);
    });
});
