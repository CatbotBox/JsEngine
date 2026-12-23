import {beforeEach, describe, expect, test} from "../testing/harness";
import type {World} from "./world";
import {entityIndexOf} from "./entity";
import type {Entity} from "./entity";
import {commandBufferOf, EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {getEntityName, getOwnerInferred} from "./ownership";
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

    test("a stopped world gives back the numbers of its entities, disabled and still ordered ones too, and leaves another world's alone", () => {
        const manager = world.entityManager, {world: other} = loggedWorld(), kept = other.entityManager.createEntity("kept", [new Position()]);
        const placed = manager.createEntity("placed", [new Position()]), disabled = manager.createEntity("disabled", [new Position()]), bare = manager.createEntity("bare");
        manager.setEnabledState(disabled, false);
        const ordered = commandBufferOf(world).createEntity("ordered", [new Position()]), entities = [placed, disabled, bare, ordered];

        world.stop();
        world.stop();

        expect(entities.map(getEntityName)).toEqual(entities.map(() => undefined));
        expect(entities.map(getOwnerInferred)).toEqual(entities.map(() => undefined));
        expect([getEntityName(kept), other.entityManager.hasComponent(kept, Position)]).toEqual(["kept", true]);
        const numbersOf = (list: readonly Entity[]): number[] => list.map(entityIndexOf).sort((a, b) => a - b);
        const next = entities.map(() => other.entityManager.createEntity());
        expect(numbersOf(next)).toEqual(numbersOf(entities));
        expect(entities.map(entity => other.entityManager.exists(entity))).toEqual(entities.map(() => false));
    });

    test("a system that stops the world still finds its entities until the step is over, whichever way the world is stepped", () => {
        for (const step of [(current: World) => current.step(FRAME_MS), (current: World) => current.stepSimulation(FRAME_MS)]) {
            const {world: stepped} = loggedWorld(), entity = stepped.entityManager.createEntity("p", [new Position()]);
            let foundAfterStop = false;
            stepped.createSystem(probe([], "stopper", {run: current => {
                current.stop();
                foundAfterStop = current.entityManager.hasComponent(entity, Position);
            }}));
            step(stepped);
            expect([foundAfterStop, stepped.entityManager.exists(entity)]).toEqual([true, false]);
        }
    });

    test("a world that keeps its entities when stopped goes on using them, and gives them back when it is stopped without", () => {
        const entity = world.entityManager.createEntity("p", [new Position()]);
        world.keepsEntitiesWhenStopped = true;
        world.stop();
        expect([world.entityManager.exists(entity), getEntityName(entity)]).toEqual([true, "p"]);
        world.keepsEntitiesWhenStopped = false;
        world.stop();
        expect(world.entityManager.exists(entity)).toBe(false);
    });
});
