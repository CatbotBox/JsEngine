import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {ComponentType} from "./componentType";
import type {EntityCommandBuffer} from "./entityCommandBuffer";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import type {Entity} from "./entity";
import {DISABLED, ENABLED, Position, rowsChangedSince, Tag, Velocity} from "./coreTestFixtures";

class NeedsPosition extends Component {
    static readonly requires = [Position];
}

class NeedsMotion extends Component {
    static readonly requires = [Position, Velocity];
}

let world: World;
let em: EntityManager;
let cbSystem: EntityCommandBufferSystem;
let cb: EntityCommandBuffer;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
    cbSystem = world.getOrCreateSystem(EntityCommandBufferSystem);
    cb = cbSystem.getEntityCommandBuffer();
});

function xOf(entity: Entity): number {
    return em.getComponent<Position>(entity, Position)!.x;
}

describe("EntityCommandBuffer", () => {
    test("changes wait for playback, which empties the buffer", () => {
        const positions = new EntityQuery(world, [Position]);
        const e = cb.createEntity("deferred");
        cb.addComponent(e, new Position(1, 2));
        expect([em.exists(e), positions.enabledEntityCount(), cb.isEmpty]).toEqual([false, 0, false]);

        cbSystem.update();
        cbSystem.update();
        expect([em.exists(e), positions.enabledEntityCount(), cb.isEmpty]).toEqual([true, 1, true]);
        expect(xOf(e)).toBe(1);
    });

    test("commands for an entity destroyed before playback are dropped", () => {
        const gone = em.createEntity("gone", [new Position()]);
        const kept = em.createEntity("kept", [new Position()]);
        em.setEnabledState(kept, DISABLED);
        cb.setEnabledState(gone, ENABLED);
        cb.addComponent(gone, new Tag());
        cb.setEnabledState(kept, ENABLED);
        em.destroyEntity(gone);

        cbSystem.update();
        expect(em.exists(gone)).toBe(false);
        expect(em.isEnabled(kept)).toBe(true);
    });

    test("hasPendingWrite reports a queued add or set of a type until a removal or playback clears it", () => {
        const added = em.createEntity("added", [new Position()]);
        const replaced = em.createEntity("replaced", [new Position()]);
        cb.addComponent(added, new Velocity());
        cb.setComponent(replaced, new Position(1, 2));

        expect(cb.hasPendingWrite(added, Velocity)).toBe(true);
        expect(cb.hasPendingWrite(added, ComponentType.of(Velocity))).toBe(true);
        expect(cb.hasPendingWrite(replaced, Position)).toBe(true);
        expect(cb.hasPendingWrite(added, Position)).toBe(false);
        expect(cb.hasPendingWrite(replaced, Velocity)).toBe(false);

        cb.removeComponent(added, Velocity);
        expect(cb.hasPendingWrite(added, Velocity)).toBe(false);

        cbSystem.update();
        expect(cb.hasPendingWrite(replaced, Position)).toBe(false);
    });

    test("an entity created and destroyed in the same buffer never exists", () => {
        const e = cb.createEntity("doomed", [new Position()]);
        cb.destroyEntity(e);
        cbSystem.update();
        expect([em.exists(e), em.nameOf(e), world.enabledEntityCount]).toEqual([false, undefined, 0]);
    });

    test("of several commands for one type the last add or remove counts, an add wins over a set, and a set on a new entity adds", () => {
        const created = cb.createEntity("created", [new Position(1), new Velocity()]);
        cb.removeComponent(created, Velocity);
        cb.addComponent(created, new Position(2));
        cb.setComponent(created, new Position(9));
        cb.setComponent(created, new Tag());
        cb.setEnabledState(created, DISABLED);
        const existing = em.createEntity("existing", [new Velocity()]);
        cb.addComponent(existing, new Position(3));
        cb.setComponent(existing, new Position(4));
        cb.removeComponent(existing, Velocity);
        cbSystem.update();

        expect([xOf(created), em.hasComponent(created, Velocity), em.hasComponent(created, Tag), em.isEnabled(created)]).toEqual([2, false, true, false]);
        expect([xOf(existing), em.hasComponent(existing, Velocity)]).toEqual([3, false]);
    });

    test("a required companion keeps an add or set of its type recorded by an earlier call", () => {
        const created = cb.createEntity("created", [new Position(5)]);
        cb.addComponent(created, new NeedsPosition());
        const existing = em.createEntity("existing", [new Tag()]);
        cb.setComponent(existing, new Position(7));
        cb.addComponents(existing, [new NeedsMotion()]);
        cbSystem.update();
        expect([xOf(created), xOf(existing), em.hasComponent(existing, Velocity)]).toEqual([5, 7, true]);
    });

    test("a tracked handle from the buffer wakes change filters after playback", () => {
        const e = cb.createEntity("tracked");
        const handle = cb.addTrackedComponent(e, new Position(1));
        cbSystem.update();
        const mark = world.changeStamps.advance();
        expect(rowsChangedSince(world, mark, [Position])).toEqual([]);
        handle.x = 42;
        expect(rowsChangedSince(world, mark, [Position])).toEqual([e]);
        expect(xOf(e)).toBe(42);
    });
});
