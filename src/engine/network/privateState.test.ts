import {describe, expect, test} from "../testing/harness";
import {Component} from "../core";
import type {Entity, World} from "../core";
import {componentSchema} from "../scene/componentSchemaBuilder";
import {PILOT_PREFAB_PATH} from "../testing/replicationPrefabs";
import {ReplicationRig, spawnPrefab} from "../testing/replicationRig";
import {Purse, PurseThing, replicationRegistry} from "../testing/replicationComponents";
import {ownedGhostsIn} from "../testing/inputCommandRig";
import type {ClientSession} from "../testing/networkSessions";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {NetworkClientState} from "./networkClient";
import {NetworkId} from "./networkId";
import {NetworkMessageKind} from "./networkMessages";
import {NetworkSettings} from "./networkSettings";
import {privateComponentsOf} from "./privateLayout";
import {decodedPrivateState, encodedPrivateState} from "./privateState";
import {PrivateViewers} from "./privateViewers";
import {plainRecordOf, takeRecordChange, writeRecordChange, writeWholeRecord} from "./privateValues";
import {ReplicationLayout} from "./replicationLayout";

const SETTLE_TICKS = 40;
const RARE_SNAPSHOTS_PER_SECOND = 2;
const ROUNDS = 4;

class Shown extends Component {
    public static readonly isPrivate = true;

    public level = 1;
}

function thing(name: string, count: number): PurseThing {
    return Object.assign(new PurseThing(), {name, count});
}

function purseIn(world: World, entity: Entity): Purse | undefined {
    return world.entityManager.getComponent<Purse>(entity, Purse);
}

function purseSeenBy({world}: ClientSession): Purse | undefined {
    const [ghost] = ownedGhostsIn(world);
    return ghost === undefined ? undefined : purseIn(world, ghost.entity);
}

function spawnOwned(rig: ReplicationRig, {client}: ClientSession) {
    const spawned = spawnPrefab(rig.server.world, PILOT_PREFAB_PATH);
    spawned.rootComponent(GhostOwner).connectionId = client.connectionId;
    return spawned;
}

function seenBy({world}: ClientSession, rig: ReplicationRig, entityOnServer: Entity): Entity {
    const idOf = (each: World, entity: Entity): number | undefined => each.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id, id = idOf(rig.server.world, entityOnServer);
    return [...world.entities()].find(entity => idOf(world, entity) === id)!;
}

function rigWithOwner() {
    const rig = new ReplicationRig(), owner = rig.addClient(), other = rig.addClient(), privateBytes: {connectionId: number, bytes: number}[] = [];
    rig.run(SETTLE_TICKS);
    for (const {link, id} of rig.server.server.connections) {
        const send = link.send.bind(link);
        link.send = payload => {
            if (payload[0] === NetworkMessageKind.PrivateState) privateBytes.push({connectionId: id, bytes: payload.length});
            send(payload);
        };
    }
    const spawned = spawnOwned(rig, owner);
    rig.run(1);
    const purse = rig.server.world.entityManager.addTrackedComponent(spawned.root, Object.assign(new Purse(), {coins: 5, note: "under the third stone", things: [thing("pick", 1), thing("scrap", 20)]}));
    rig.run(SETTLE_TICKS);
    return {rig, owner, other, purse, entity: spawned.root, privateBytes};
}

describe("private state", () => {
    test("reaches the owner with its lists and texts, and nobody else", () => {
        const {owner, other, privateBytes} = rigWithOwner();
        expect(purseSeenBy(owner)).toEqual(Object.assign(new Purse(), {coins: 5, note: "under the third stone", things: [thing("pick", 1), thing("scrap", 20)]}));
        expect(purseSeenBy(other)).toBe(undefined);
        expect(privateBytes.map(({connectionId}) => connectionId)).toEqual([owner.client.connectionId]);
    });

    test("waits for the ghost it belongs to when snapshots are rare", () => {
        const rig = new ReplicationRig(), owner = rig.addClient();
        rig.run(SETTLE_TICKS);
        rig.server.world.resources.getOrCreate(NetworkSettings).snapshotsPerSecond = RARE_SNAPSHOTS_PER_SECOND;
        for (let round = 1; round <= ROUNDS; round++) {
            const {root} = spawnOwned(rig, owner);
            rig.run(1);
            rig.server.world.entityManager.addTrackedComponent(root, Object.assign(new Purse(), {coins: round}));
            rig.run(SETTLE_TICKS * 3 + round);
            expect(ownedGhostsIn(owner.world).map(({entity}) => purseIn(owner.world, entity)?.coins)).toEqual([round]);
            rig.server.world.entityManager.destroyEntity(root);
            rig.run(SETTLE_TICKS * 3);
        }
    });

    test("is sent once when something in it changed, as the difference", () => {
        const {rig, owner, purse, privateBytes} = rigWithOwner(), before = privateBytes.length;
        rig.run(SETTLE_TICKS);
        expect(privateBytes.length).toBe(before);
        purse.things[1].count = 19;
        rig.run(SETTLE_TICKS);
        expect(privateBytes.slice(before)).toEqual([{connectionId: owner.client.connectionId, bytes: 2 + "[[1,1,1,{\"things\":{\"length\":2,\"at\":{\"1\":{\"count\":19}}}}]]".length}]);
        expect(purseSeenBy(owner)!.things).toEqual([thing("pick", 1), thing("scrap", 19)]);
        purse.things.splice(0, 1);
        purse.things.push(thing("rope", 2), thing("nail", 9));
        rig.run(SETTLE_TICKS);
        expect(purseSeenBy(owner)!.things).toEqual([thing("scrap", 19), thing("rope", 2), thing("nail", 9)]);
    });

    test("goes to a new owner as it is then, and the old one has nothing left of it", () => {
        const {rig, owner, other, purse, entity} = rigWithOwner();
        rig.server.world.entityManager.getComponent<GhostOwner>(entity, GhostOwner)!.connectionId = other.client.connectionId;
        purse.note = "only for the second one";
        rig.run(SETTLE_TICKS);
        expect([purseSeenBy(owner), purseSeenBy(other)!.note, purseSeenBy(other)!.coins]).toEqual([new Purse(), "only for the second one", 5]);
    });

    test("that changed while somebody else had the ghost for a moment comes whole, without what happened in between", () => {
        const {rig, owner, other, purse, entity} = rigWithOwner(), ghostOwner = rig.server.world.entityManager.getComponent<GhostOwner>(entity, GhostOwner)!, payloads: string[] = [];
        const {link} = rig.server.server.connectionWithId(owner.client.connectionId)!, send = link.send.bind(link);
        link.send = payload => {
            payloads.push(Buffer.from(payload).toString("latin1"));
            send(payload);
        };
        for (let round = 0; round < 12; round++) {
            ghostOwner.connectionId = round % 2 === 0 ? other.client.connectionId : NO_GHOST_OWNER;
            purse.note = `hidden ${round}`;
            rig.run(1 + round % 6);
            purse.note = `shown ${round}`;
            ghostOwner.connectionId = owner.client.connectionId;
            rig.run(SETTLE_TICKS + round);
            expect(purseSeenBy(owner)!.note).toBe(`shown ${round}`);
        }
        expect(payloads.filter(payload => payload.includes("hidden"))).toEqual([]);
    });

    test("larger than a message arrives in parts", () => {
        const {rig, owner, purse, privateBytes} = rigWithOwner(), before = privateBytes.length;
        purse.note = "ä".repeat(150_000);
        purse.coins = 7;
        rig.run(SETTLE_TICKS);
        expect([purseSeenBy(owner)!.note === purse.note, purseSeenBy(owner)!.coins, privateBytes.length - before]).toEqual([true, 7, 19]);
    });

    test("stops in the middle when the one who gets it loses the right, and the next news are whole", () => {
        const {rig, other, purse, entity, privateBytes} = rigWithOwner(), viewers = rig.server.world.resources.getOrCreate(PrivateViewers), connection = rig.server.server.connectionWithId(other.client.connectionId)!;
        purse.note = "n".repeat(400_000);
        rig.run(SETTLE_TICKS);
        const before = privateBytes.length, partsSent = () => privateBytes.slice(before).filter(({connectionId}) => connectionId === connection.id);
        viewers.show(connection, entity, Purse);
        rig.run(5);
        viewers.hide(connection, entity, Purse);
        rig.run(SETTLE_TICKS);
        expect([partsSent().filter(({bytes}) => bytes > 1000).length, partsSent().at(-1)!.bytes < 100, purseIn(other.world, seenBy(other, rig, entity)) === undefined]).toEqual([5, true, true]);
        viewers.show(connection, entity, Purse);
        rig.run(SETTLE_TICKS);
        expect(purseIn(other.world, seenBy(other, rig, entity))!.note.length).toBe(400_000);
    });

    test("of their own that changed with a view that was broken off still arrives", () => {
        const {rig, other, purse, entity} = rigWithOwner(), viewers = rig.server.world.resources.getOrCreate(PrivateViewers), connection = rig.server.server.connectionWithId(other.client.connectionId)!, {root} = spawnOwned(rig, other);
        purse.note = "n".repeat(400_000);
        rig.run(1);
        const own = rig.server.world.entityManager.addTrackedComponent(root, new Purse());
        rig.run(SETTLE_TICKS);
        own.coins = 8;
        viewers.show(connection, entity, Purse);
        rig.run(3);
        viewers.hide(connection, entity, Purse);
        rig.run(SETTLE_TICKS);
        expect([purseIn(other.world, seenBy(other, rig, root))?.coins, purseIn(other.world, seenBy(other, rig, entity))]).toEqual([8, undefined]);
    });

    test("is shown to a link, not to whoever has its number later", () => {
        const {rig, owner, other, entity} = rigWithOwner(), viewers = new PrivateViewers(), [first, second] = [owner, other].map(({client}) => rig.server.server.connectionWithId(client.connectionId)!);
        viewers.show(first, entity, Purse);
        expect([viewers.viewsOf(first).length, viewers.viewsOf({id: first.id, link: second.link}).length]).toEqual([1, 0]);
    });

    test("larger than any private state may be is named once, waits without harm, and comes whole when it fits", () => {
        const {rig, owner, purse} = rigWithOwner();
        purse.note = "a".repeat(9_000_000);
        const errors = consoleMessagesDuring("error", () => rig.run(SETTLE_TICKS));
        expect([errors.length, errors[0].includes("doesn't see it until it is smaller"), owner.client.state]).toEqual([1, true, NetworkClientState.Connected]);
        purse.note = "short again";
        purse.coins = 6;
        rig.run(SETTLE_TICKS);
        expect([purseSeenBy(owner)!.note, purseSeenBy(owner)!.coins]).toEqual(["short again", 6]);
    });

    test("is another build's business: two sides that describe it differently don't talk, and a mistake is named", () => {
        const shown = componentSchema(Shown, "Shown").number("level").build(), texts = [[], [shown], [componentSchema(Shown, "Shown").integer("level").build()]].map(schemas => new ReplicationLayout([], 0, schemas).canonicalText);
        expect(texts).toEqual(["", "|private|Shown(level:number)", "|private|Shown(level:integer)"]);
        expect(() => privateComponentsOf([componentSchema(Shown, "Shown").number("level").replicated().build()])).toThrow("is private, so its field \"level\" cannot also be replicated");
        expect(() => privateComponentsOf([componentSchema(class extends Shown {
            public place = [0, 0, 0];
        }, "Shown").vec3("place" as never).build()])).toThrow("of kind \"vec3\" cannot be private state");
    });

    test("that doesn't have its form is refused, and every change arrives as the same value", () => {
        const [component] = privateComponentsOf([replicationRegistry().schemas.find(schema => schema.name === "Purse")!]), {fields} = component.schema, live = new Purse();
        for (const text of ["", "{", "{}", "[1]", "[[1,0,0]]", "[[1,7,0,{}]]", "[[1,0,9,{}]]", "[[\"1\",0,0,{}]]"]) expect(() => decodedPrivateState(new TextEncoder().encode(text), [component])).toThrow("does not have its form");
        for (const value of [null, {coins: 1.5, note: "", things: []}, {coins: 1, note: 2, things: []}, {coins: 1, note: "", things: {}}, {coins: 1, note: ""}]) expect(() => writeWholeRecord(fields, value as never, live, "Purse")).toThrow("does not fit Purse");
        for (const change of [{things: {length: 3, at: {}}}, {things: {length: 1, at: {"5": {name: "", count: 1}}}}, {things: {length: -1, at: {}}}]) expect(() => writeRecordChange(fields, change as never, live, "Purse")).toThrow("does not fit Purse");
        const source = new Purse(), known = plainRecordOf(fields, source as never, "Purse");
        source.things.push(thing("a", 1));
        const change = takeRecordChange(fields, source as never, known, "Purse")!, [entry] = decodedPrivateState(encodedPrivateState([{ghostId: 1, component, news: 1, value: change}]), [component]);
        const arrived = new Purse();
        writeRecordChange(fields, entry.value, arrived, "Purse");
        expect([arrived, takeRecordChange(fields, source as never, known, "Purse")]).toEqual([source, undefined]);
        source.coins = Number.NaN;
        expect(() => takeRecordChange(fields, source as never, known, "Purse")).toThrow("Purse.coins is NaN, which cannot be sent");
    });
});
