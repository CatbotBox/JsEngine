import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import {ComponentType} from "./componentType";
import type {EntityManager} from "./entityManager";
import {EntityCommandBuffer} from "./entityCommandBuffer";
import {EntityQuery} from "./entityQuery";
import {NULL_ENTITY} from "./entity";
import type {Entity} from "./entity";
import {getOwner} from "./ownership";

interface HookCall {
    readonly hook: "added" | "removed";
    readonly entity: Entity;
    readonly label: string;
    readonly heldAtCall: boolean;
    readonly existedAtCall: boolean;
}

let calls: HookCall[] = [];

function heldComponentOf(world: World, entity: Entity, component: Component): boolean {
    const archetype = getOwner(world, entity);
    const column = archetype?.getColumn(ComponentType.of(component.constructor as new () => Component));
    const row = archetype?.getIndexOfEntity(entity);
    return column !== undefined && row !== undefined && column.get(row) === component;
}

function record(hook: HookCall["hook"], world: World, entity: Entity, component: Watched): void {
    calls.push({hook, entity, label: component.label, heldAtCall: heldComponentOf(world, entity, component), existedAtCall: world.entityManager.exists(entity)});
}

class Watched extends Component {
    constructor(public label = "watched") {
        super();
    }

    static onAdded(world: World, entity: Entity, component: Watched): void {
        record("added", world, entity, component);
    }

    static onRemoved(world: World, entity: Entity, component: Watched): void {
        record("removed", world, entity, component);
    }
}

class WatchedKind extends Watched {
}

class Plain extends Component {
}

class Companion extends Component {
}

class WatchedWithCompanion extends Component {
    static readonly requires = [Companion];

    static onAdded(world: World, entity: Entity): void {
        calls.push({hook: "added", entity, label: "companion seen", heldAtCall: world.entityManager.hasComponent(entity, Companion), existedAtCall: true});
    }
}

class Pointer extends Component {
    constructor(public target: Entity = NULL_ENTITY) {
        super();
    }

    static onAdded(world: World, entity: Entity, component: Pointer): void {
        calls.push({hook: "added", entity, label: "target exists", heldAtCall: world.entityManager.hasComponent(component.target, Plain), existedAtCall: world.entityManager.exists(component.target)});
    }
}

class Meddler extends Component {
    static onRemoved(world: World, entity: Entity): void {
        world.entityManager.createEntity("meddled", [new Plain()]);
    }
}

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
    calls = [];
});

function summary(): string[] {
    return calls.map(call => `${call.hook} ${call.label}`);
}

function played(buffer: EntityCommandBuffer): void {
    buffer.playback(em);
}

describe("onAdded and onRemoved through the entity manager", () => {
    test("createEntity runs onAdded once per component once every component and companion is placed", () => {
        const entity = em.createEntity("e", [new Plain(), new Watched("a"), new WatchedWithCompanion()]);
        expect(summary()).toEqual(["added a", "added companion seen"]);
        expect(calls.every(call => call.entity === entity && call.heldAtCall && call.existedAtCall)).toBe(true);
    });

    test("addComponent runs onAdded once, and adding a type the entity already has runs nothing", () => {
        const entity = em.createEntity("e", [new Plain()]);
        em.addComponent(entity, new Watched("a"));
        em.addComponent(entity, new Watched("ignored"));
        em.addTrackedComponent(entity, new Watched("ignored too"));
        expect(summary()).toEqual(["added a"]);
        expect(calls[0].heldAtCall).toBe(true);
    });

    test("addComponents runs onAdded for each type it adds", () => {
        const entity = em.createEntity("e", [new Plain()]);
        em.addComponents(entity, [new Watched("a"), new Companion(), new WatchedKind("b")]);
        expect(summary()).toEqual(["added a", "added b"]);
        expect(calls.every(call => call.heldAtCall)).toBe(true);
    });

    test("setComponent runs onRemoved for the replaced instance, then onAdded for the new one, and nothing for the same instance", () => {
        const kept = new Watched("first");
        const entity = em.createEntity("e", [kept]);
        calls = [];
        em.setComponent(entity, kept);
        expect(summary()).toEqual([]);
        em.setComponent(entity, new Watched("second"));
        expect(summary()).toEqual(["removed first", "added second"]);
        expect(calls.map(call => call.heldAtCall)).toEqual([false, true]);
    });

    test("removeComponent runs onRemoved after the component left, and nothing when it was not there", () => {
        const entity = em.createEntity("e", [new Watched("a"), new Plain()]);
        calls = [];
        em.removeComponent(entity, Watched);
        em.removeComponent(entity, Watched);
        expect(summary()).toEqual(["removed a"]);
        expect([calls[0].heldAtCall, calls[0].existedAtCall]).toEqual([false, true]);
    });

    test("destroyEntity runs onRemoved for each hooked component after the entity is gone", () => {
        const entity = em.createEntity("e", [new Watched("a"), new WatchedKind("b"), new Plain()]);
        calls = [];
        em.destroyEntity(entity);
        expect(summary()).toEqual(["removed a", "removed b"]);
        expect(calls.every(call => call.entity === entity && !call.existedAtCall)).toBe(true);
    });

    test("destroyQuery runs onRemoved for every row of an archetype with a hook and walks no row of one without", () => {
        const hooked = [em.createEntity("h1", [new Watched("h1"), new Plain()]), em.createEntity("h2", [new Watched("h2"), new Plain()])];
        em.createEntity("p1", [new Plain()]);
        calls = [];
        em.destroyQuery(new EntityQuery(world, [Plain]));
        expect(summary().sort()).toEqual(["removed h1", "removed h2"]);
        expect(calls.map(call => call.entity).sort()).toEqual([...hooked].sort());
        expect(calls.every(call => !call.existedAtCall)).toBe(true);
        expect(world.entityManager.exists(hooked[0])).toBe(false);
    });

    test("an archetype records whether any of its types has onRemoved", () => {
        const plain = em.createEntity("plain", [new Plain(), new WatchedWithCompanion()]);
        const watched = em.createEntity("watched", [new Plain(), new WatchedKind()]);
        expect(getOwner(world, plain)!.hasRemovalHooks).toBe(false);
        expect(getOwner(world, watched)!.hasRemovalHooks).toBe(true);
        expect(getOwner(world, watched)!.removalHookTypes).toEqual([ComponentType.of(WatchedKind)]);
    });

    test("a subclass inherits its base class hooks", () => {
        expect(ComponentType.of(WatchedKind).onAdded).toBe(Watched.onAdded);
        expect(ComponentType.of(WatchedKind).onRemoved).toBe(Watched.onRemoved);
        expect(ComponentType.of(Plain).onAdded).toBeUndefined();
    });

    test("a hook that changes the world's structure throws", () => {
        const entity = em.createEntity("e", [new Meddler()]);
        expect(() => em.destroyEntity(entity)).toThrow("hooks may change component data but not add, remove or delete");
        expect(em.exists(entity)).toBe(false);
    });
});

describe("onAdded and onRemoved through a command buffer", () => {
    test("recording runs no hook, and playback runs onAdded for created entities and added components", () => {
        const existing = em.createEntity("existing", [new Plain()]);
        calls = [];
        const buffer = new EntityCommandBuffer();
        buffer.createEntity("created", [new Watched("created")]);
        buffer.addComponent(existing, new Watched("added"));
        expect(summary()).toEqual([]);
        played(buffer);
        expect(summary()).toEqual(["added created", "added added"]);
        expect(calls.every(call => call.heldAtCall)).toBe(true);
    });

    test("playback runs onAdded once every entity of the buffer is in place", () => {
        const buffer = new EntityCommandBuffer();
        const pointer = buffer.createEntity("pointer");
        const target = buffer.createEntity("target", [new Plain()]);
        buffer.addComponent(pointer, new Pointer(target));
        played(buffer);
        expect(calls.map(call => [call.label, call.existedAtCall, call.heldAtCall])).toEqual([["target exists", true, true]]);
    });

    test("playback runs onRemoved as each entity changes and onAdded once every entity has changed", () => {
        const replaced = em.createEntity("replaced", [new Watched("old"), new Plain()]);
        const stripped = em.createEntity("stripped", [new Watched("stripped"), new Plain()]);
        calls = [];
        const buffer = new EntityCommandBuffer();
        buffer.setComponent(replaced, new Watched("new"));
        buffer.removeComponent(stripped, Watched);
        played(buffer);
        expect(summary()).toEqual(["removed old", "removed stripped", "added new"]);
        expect(calls.map(call => call.heldAtCall)).toEqual([false, false, true]);
    });

    test("playback of a replacement that moves the entity to another archetype runs both hooks", () => {
        const entity = em.createEntity("e", [new Watched("old")]);
        calls = [];
        const buffer = new EntityCommandBuffer();
        buffer.setComponent(entity, new Watched("new"));
        buffer.addComponent(entity, new Plain());
        played(buffer);
        expect(summary()).toEqual(["removed old", "added new"]);
    });

    test("playback of destroyEntity and destroyQuery runs onRemoved", () => {
        const single = em.createEntity("single", [new Watched("single")]);
        em.createEntity("queried", [new Watched("queried"), new Plain()]);
        calls = [];
        const buffer = new EntityCommandBuffer();
        buffer.destroyEntity(single);
        buffer.destroyQuery(new EntityQuery(world, [Plain]));
        played(buffer);
        expect(summary()).toEqual(["removed single", "removed queried"]);
        expect(calls.every(call => !call.existedAtCall)).toBe(true);
    });

    test("an entity created and destroyed in the same buffer runs no hook", () => {
        const buffer = new EntityCommandBuffer();
        const entity = buffer.createEntity("brief", [new Watched("brief")]);
        buffer.destroyEntity(entity);
        played(buffer);
        expect(summary()).toEqual([]);
    });

    test("a component added during playback and its entity destroyed in the same playback runs onAdded before onRemoved", () => {
        const entity = em.createEntity("e", [new Plain()]);
        calls = [];
        const buffer = new EntityCommandBuffer();
        buffer.addComponent(entity, new Watched("short"));
        buffer.destroyQuery(new EntityQuery(world, [Plain]));
        played(buffer);
        expect(summary()).toEqual(["added short", "removed short"]);
    });
});
