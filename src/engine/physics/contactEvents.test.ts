import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import {World} from "../core/world";
import {Mulberry32Random} from "../math/randomSource";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {AfterPhysicsSystemGroup} from "./afterPhysicsSystemGroup";
import {BodyMotionType} from "./bodyMotionType";
import {ContactEvents} from "./contactEvents";
import type {ReadonlyContactList} from "./contactList";
import {PhysicsBody} from "./physicsBody";
import {PHYSICS_SYSTEM_GROUP_PRIORITY} from "./physicsPriorities";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {NO_TICK, PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const AFTER_PHYSICS_PRIORITY = PHYSICS_SYSTEM_GROUP_PRIORITY + 1;
const BEFORE_PHYSICS_PRIORITY = PHYSICS_SYSTEM_GROUP_PRIORITY - 1;
const RADIUS = 1;
const TOUCHING_X = 1, APART_X = 5;
const ENABLED = true, DISABLED = false;
const FIRST_UPDATE_TICKS = 0, EVERY_TICK = 1, SKIPPED_TICKS = 2;
const CROWD_PLAYERS = 4, CROWD_COINS = 5, CROWD_SEED = 3, CROWD_SPREAD_UNITS = 0.5;
const PROBE_X = 20;

class Player extends Component {
}

class Pickup extends Component {
}

class Spent extends Component {
}

class PlayerContacts extends System {
    public readonly contacts = new ContactEvents(this, [Player]);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
        this.contacts.update();
    }
}

class EarlyPlayerContacts extends System {
    public readonly contacts = new ContactEvents(this, [Player]);

    override priority(): number {
        return BEFORE_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
        this.contacts.update();
    }
}

class PickupContacts extends System {
    public readonly contacts = new ContactEvents(this, [Player], {others: [Pickup], othersWithout: [Spent]});

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
        this.contacts.update();
    }
}

class OwnQueryContacts extends System {
    private readonly players = this.createEntityQuery([Player]);
    public readonly contacts = new ContactEvents(this, this.players);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
        this.contacts.update();
    }
}

class OverlapThenContacts extends System {
    public readonly contacts = new ContactEvents(this, [Player]);
    public readonly seen: Entity[] = [];

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
        const physics = this.world.resources.get(PhysicsWorld);
        const count = physics.overlapSphere(PROBE_X, 0, 0, RADIUS);
        this.contacts.update();
        for (let k = 0; k < count; k++) this.seen.push(physics.entityOf(physics.hits[k]));
    }
}

interface ContactNames {
    readonly entered: string[];
    readonly stayed: string[];
    readonly exited: string[];
}

const NOTHING: ContactNames = {entered: [], stayed: [], exited: []};

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

function sphere(world: World, name: string, x: number, ...tags: Component[]): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(x, 0, 0), new SphereCollider(RADIUS), ...tags]);
}

function moveTo(world: World, entity: Entity, x: number): void {
    world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.x = x;
}

function pairsOf(list: ReadonlyContactList): [Entity, Entity][] {
    return Array.from({length: list.count}, (_, k): [Entity, Entity] => [list.subjectAt(k), list.otherAt(k)]);
}

function namesIn(world: World, list: ReadonlyContactList): string[] {
    return pairsOf(list).map(([subject, other]) => `${world.entityManager.nameOf(subject)}>${world.entityManager.nameOf(other)}`).sort();
}

function contactNames(world: World, contacts: ContactEvents): ContactNames {
    return {entered: namesIn(world, contacts.entered), stayed: namesIn(world, contacts.stayed), exited: namesIn(world, contacts.exited)};
}

function byUnsignedPair(a: readonly [Entity, Entity], b: readonly [Entity, Entity]): number {
    return a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1];
}

describe("ContactEvents", () => {
    test("a contact enters, stays while touching and exits once apart", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts;
        sphere(world, "player", 0, new Player());
        const coin = sphere(world, "coin", APART_X);
        world.step();
        expect(contactNames(world, contacts)).toEqual(NOTHING);
        expect(contacts.ticksSinceLastUpdate).toBe(FIRST_UPDATE_TICKS);
        moveTo(world, coin, TOUCHING_X);
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, entered: ["player>coin"]});
        expect(contacts.snapshotTick).toBe(world.time.tickCount);
        expect(contacts.ticksSinceLastUpdate).toBe(EVERY_TICK);
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, stayed: ["player>coin"]});
        moveTo(world, coin, APART_X);
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, exited: ["player>coin"]});
        world.step();
        expect(contactNames(world, contacts)).toEqual(NOTHING);
    });

    test("a reader created mid-game sees every current contact enter on its first update", () => {
        const world = newWorldWithPhysics();
        sphere(world, "player", 0, new Player());
        sphere(world, "coin", TOUCHING_X);
        sphere(world, "rock", -TOUCHING_X);
        world.step();
        world.step();
        const contacts = world.getOrCreateSystem(PlayerContacts).contacts;
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, entered: ["player>coin", "player>rock"]});
        expect(contacts.ticksSinceLastUpdate).toBe(FIRST_UPDATE_TICKS);
    });

    test("a reader that skips ticks still gets the exits on its next update", () => {
        const world = newWorldWithPhysics(), reader = world.getOrCreateSystem(PlayerContacts);
        sphere(world, "player", 0, new Player());
        const coin = sphere(world, "coin", TOUCHING_X);
        world.step();
        expect(contactNames(world, reader.contacts).entered).toEqual(["player>coin"]);
        reader.enabled = DISABLED;
        moveTo(world, coin, APART_X);
        for (let k = 0; k < SKIPPED_TICKS; k++) world.step();
        reader.enabled = ENABLED;
        world.step();
        expect(contactNames(world, reader.contacts)).toEqual({...NOTHING, exited: ["player>coin"]});
        expect(reader.contacts.ticksSinceLastUpdate).toBe(SKIPPED_TICKS + EVERY_TICK);
    });

    test("a destroyed subject or other exits under its stale handle", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts, em = world.entityManager;
        const keeper = sphere(world, "keeper", 0, new Player()), coin = sphere(world, "coin", TOUCHING_X);
        const leaver = sphere(world, "leaver", 10, new Player()), gem = sphere(world, "gem", 10 + TOUCHING_X);
        world.step();
        expect(contacts.entered.count).toBe(2);
        em.destroyEntity(coin);
        em.destroyEntity(leaver);
        world.step();
        const expected: [Entity, Entity][] = [[keeper, coin], [leaver, gem]];
        expect(pairsOf(contacts.exited)).toEqual(expected.sort(byUnsignedPair));
        expect(em.exists(coin) || em.exists(leaver)).toBe(false);
        expect(contacts.entered.count + contacts.stayed.count).toBe(0);
    });

    test("a change of owner exits the old owner and enters the new one", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts, em = world.entityManager;
        sphere(world, "player", 0, new Player());
        const body = em.createEntity("body", [new LocalPosition(1.5, 0, 0), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        const part = em.createEntity("part", [new LocalPosition(), new SphereCollider(RADIUS), new Parent(body)]);
        world.step();
        expect(contactNames(world, contacts).entered).toEqual(["player>body"]);
        em.addComponent(part, new Trigger());
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, entered: ["player>part"], exited: ["player>body"]});
    });

    test("a compound part as subject reports its body's contacts under its own entity", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts, em = world.entityManager;
        const body = em.createEntity("body", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        em.createEntity("hand", [new LocalPosition(-1, 0, 0), new SphereCollider(RADIUS), new Parent(body), new Player()]);
        em.createEntity("foot", [new LocalPosition(1, 0, 0), new SphereCollider(RADIUS), new Parent(body)]);
        sphere(world, "coin", 2.5);
        world.step();
        expect(contactNames(world, contacts).entered).toEqual(["hand>coin"]);
    });

    test("when the last collider goes every contact exits once, and the old snapshot never re-enters them", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(EarlyPlayerContacts).contacts, em = world.entityManager;
        const player = sphere(world, "player", 0, new Player()), coin = sphere(world, "coin", TOUCHING_X);
        world.step();
        world.step();
        expect(contactNames(world, contacts).entered).toEqual(["player>coin"]);
        em.removeComponent(player, SphereCollider);
        em.removeComponent(coin, SphereCollider);
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(false);
        expect(contactNames(world, contacts)).toEqual({...NOTHING, exited: ["player>coin"]});
        world.step();
        expect(contactNames(world, contacts)).toEqual(NOTHING);
        moveTo(world, coin, APART_X);
        em.addComponent(player, new SphereCollider(RADIUS));
        em.addComponent(coin, new SphereCollider(RADIUS));
        world.step();
        expect(contactNames(world, contacts)).toEqual(NOTHING);
        world.step();
        expect(contactNames(world, contacts)).toEqual(NOTHING);
    });

    test("with a body left but no colliders the group runs on an empty snapshot, and every contact exits once", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts, em = world.entityManager;
        em.createEntity("anchor", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        const player = sphere(world, "player", 0, new Player()), coin = sphere(world, "coin", TOUCHING_X);
        world.step();
        expect(contactNames(world, contacts).entered).toEqual(["player>coin"]);
        em.removeComponent(player, SphereCollider);
        em.removeComponent(coin, SphereCollider);
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(true);
        expect(contacts.snapshotTick).toBe(world.time.tickCount);
        expect(contactNames(world, contacts)).toEqual({...NOTHING, exited: ["player>coin"]});
        world.step();
        expect(contactNames(world, contacts)).toEqual(NOTHING);
    });

    test("a reader ordered before physics reads the previous tick's snapshot, one tick late", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(EarlyPlayerContacts).contacts;
        sphere(world, "player", 0, new Player());
        const coin = sphere(world, "coin", TOUCHING_X);
        world.step();
        expect(contactNames(world, contacts)).toEqual(NOTHING);
        expect(contacts.snapshotTick).toBe(NO_TICK);
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, entered: ["player>coin"]});
        expect(contacts.snapshotTick).toBe(world.time.tickCount - EVERY_TICK);
        moveTo(world, coin, APART_X);
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, stayed: ["player>coin"]});
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, exited: ["player>coin"]});
    });

    test("while the physics group is disabled the lists freeze, and resume when it is enabled", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts;
        const group = world.tryGetSystem(PhysicsSystemGroup)!;
        sphere(world, "player", 0, new Player());
        const coin = sphere(world, "coin", TOUCHING_X);
        world.step();
        const sealedTick = world.time.tickCount;
        group.enabled = DISABLED;
        moveTo(world, coin, APART_X);
        world.step();
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, stayed: ["player>coin"]});
        expect(contacts.snapshotTick).toBe(sealedTick);
        group.enabled = ENABLED;
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, exited: ["player>coin"]});
    });

    test("an update without PHYSICS_SYSTEMS throws, naming them", () => {
        const world = new World({platform: new MemoryPlatform()}), contacts = world.getOrCreateSystem(PlayerContacts).contacts;
        expect(() => contacts.update()).toThrow("PHYSICS_SYSTEMS");
    });

    test("others and othersWithout choose the other owners by their components", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PickupContacts).contacts, em = world.entityManager;
        sphere(world, "player", 0, new Player());
        const coin = sphere(world, "coin", TOUCHING_X, new Pickup());
        const spentCoin = sphere(world, "spentCoin", -TOUCHING_X, new Pickup(), new Spent());
        sphere(world, "rock", 0.5);
        world.step();
        expect(contactNames(world, contacts).entered).toEqual(["player>coin"]);
        em.addComponent(coin, new Spent());
        em.removeComponent(spentCoin, Spent);
        world.step();
        expect(contactNames(world, contacts)).toEqual({...NOTHING, entered: ["player>spentCoin"], exited: ["player>coin"]});
    });

    test("when both sides are subjects, both directions are reported", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts;
        sphere(world, "left", 0, new Player());
        sphere(world, "right", TOUCHING_X, new Player());
        world.step();
        expect(contactNames(world, contacts).entered).toEqual(["left>right", "right>left"]);
    });

    test("a second update in the same tick returns the tracker with its lists unchanged", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts;
        sphere(world, "player", 0, new Player());
        sphere(world, "coin", TOUCHING_X);
        world.step();
        const before = contactNames(world, contacts), ticks = contacts.ticksSinceLastUpdate, snapshotTick = contacts.snapshotTick;
        expect(contacts.update()).toBe(contacts);
        expect(contactNames(world, contacts)).toEqual(before);
        expect(before.entered).toEqual(["player>coin"]);
        expect([contacts.ticksSinceLastUpdate, contacts.snapshotTick]).toEqual([ticks, snapshotTick]);
    });

    test("a query the system owns works as the subject list", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(OwnQueryContacts).contacts;
        sphere(world, "player", 0, new Player());
        sphere(world, "coin", TOUCHING_X);
        world.step();
        expect(contactNames(world, contacts).entered).toEqual(["player>coin"]);
    });

    test("lists come sorted by unsigned subject, then other, whatever order the entities were made in", () => {
        const world = newWorldWithPhysics(), contacts = world.getOrCreateSystem(PlayerContacts).contacts;
        const random = new Mulberry32Random(CROWD_SEED), near = () => random.next() * CROWD_SPREAD_UNITS;
        const creationOrder = Array.from({length: CROWD_PLAYERS + CROWD_COINS}, (_, k) => k);
        for (let k = creationOrder.length - 1; k > 0; k--) {
            const j = Math.floor(random.next() * (k + 1));
            [creationOrder[k], creationOrder[j]] = [creationOrder[j], creationOrder[k]];
        }
        const players: Entity[] = [], everyone: Entity[] = [];
        for (const index of creationOrder) {
            const isPlayer = index < CROWD_PLAYERS;
            const entity = isPlayer ? sphere(world, "player", near(), new Player()) : sphere(world, "coin", near());
            if (isPlayer) players.push(entity);
            everyone.push(entity);
        }
        world.step();
        const expected = players.flatMap(player => everyone.filter(other => other !== player).map((other): [Entity, Entity] => [player, other])).sort(byUnsignedPair);
        expect(pairsOf(contacts.entered)).toEqual(expected);
        world.step();
        expect(pairsOf(contacts.stayed)).toEqual(expected);
    });

    test("an update between a world query and reading its hits leaves those hits alone", () => {
        const world = newWorldWithPhysics(), reader = world.getOrCreateSystem(OverlapThenContacts);
        sphere(world, "player", 0, new Player());
        sphere(world, "coin", TOUCHING_X);
        const probed = sphere(world, "probed", PROBE_X);
        world.step();
        expect(contactNames(world, reader.contacts).entered).toEqual(["player>coin"]);
        expect(reader.seen).toEqual([probed]);
    });
});
