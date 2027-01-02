import {describe, expect, test} from "../testing/harness";
import {createSystems, NetworkRoles} from "../core";
import type {Entity} from "../core";
import {GhostOwner} from "../network/ghostOwner";
import {NetworkClientState} from "../network/networkClient";
import {NetworkId} from "../network/networkId";
import {NetworkMessageKind} from "../network/networkMessages";
import {capturedConsole, consoleMessagesDuring} from "../testing/consoleCapture";
import {ownedGhostsIn} from "../testing/inputCommandRig";
import {itemKindsForTests} from "../testing/itemKindsForTests";
import {PlayerRig} from "../testing/playerRig";
import type {RigPlayer} from "../testing/playerRig";
import {DRONE_PREFAB_PATH} from "../testing/replicationPrefabs";
import {spawnPrefab} from "../testing/replicationRig";
import {ItemContainer, WornItems} from "./itemContainer";
import {ItemAnswers, ITEM_REQUEST, askToDropItems, askToMoveItems, ItemPart} from "./itemRequests";
import {Items, openItems} from "./items";
import {ITEM_SYSTEMS, ItemCheckSystem} from "./itemSystems";
import {ShownItem, ShownWornItems} from "./shownItem";

const JOIN_TICKS = 40;
const ANSWER_TICKS = 20;
const TRIES = 300;

class ItemRig {
    public readonly rig = new PlayerRig(settings => settings.mostRejoinTries = 2);
    public readonly items: Items;
    public readonly chest: Entity;

    public constructor() {
        const {world} = this.rig.server;
        world.resources.insert(itemKindsForTests());
        this.items = openItems(world);
        createSystems(world, ITEM_SYSTEMS, NetworkRoles.Server);
        this.chest = this.spawnContainer("chest", 2);
    }

    public async player(): Promise<RigPlayer> {
        const player = await this.rig.player();
        player.world.resources.insert(itemKindsForTests());
        createSystems(player.world, ITEM_SYSTEMS, NetworkRoles.Client);
        await this.rig.run(JOIN_TICKS);
        const id = player.client.connectionId, ship = this.shipOf(id), bag = this.rig.server.world.entityManager.addComponent(ship, Object.assign(new ItemContainer(), {size: 3})) as ItemContainer;
        this.items.open(this.bagOf(id) ?? bag, `bag/${id}`);
        await this.rig.run(ANSWER_TICKS);
        return player;
    }

    public shipOf(connectionId: number): Entity {
        return ownedGhostsIn(this.rig.server.world).find(({ownerId}) => ownerId === connectionId)!.entity;
    }

    public bagOf(connectionId: number): ItemContainer {
        return this.containerOn(this.shipOf(connectionId));
    }

    public containerOn(entity: Entity): ItemContainer {
        return this.rig.server.world.entityManager.getComponent<ItemContainer>(entity, ItemContainer)!;
    }

    public spawnContainer(key: string, size: number): Entity {
        const {world} = this.rig.server, {root} = spawnPrefab(world, DRONE_PREFAB_PATH);
        world.step();
        world.entityManager.addComponents(root, [Object.assign(new ItemContainer(), {size}), new ShownItem()]);
        this.items.open(this.containerOn(root), key);
        return root;
    }
}

function seen({world}: RigPlayer, entityOnServer: Entity, {rig}: ItemRig): Entity {
    const id = rig.server.world.entityManager.getComponent<NetworkId>(entityOnServer, NetworkId)!.id;
    return [...world.entities()].find(entity => world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id === id)!;
}

function ownShip({world, client}: RigPlayer): Entity {
    return ownedGhostsIn(world).find(({ownerId}) => ownerId === client.connectionId)!.entity;
}

function shownBag(player: RigPlayer): string {
    const places = player.world.entityManager.getComponent<ItemContainer>(ownShip(player), ItemContainer)?.places;
    return places === undefined ? "no bag" : places.map(({kind, count}) => count === 0 ? "-" : `${count} ${kind}`).join(", ");
}

describe("a player who asks for a step", () => {
    test("gets it done or a reason in words, sees the own bag, and nobody else does", async () => {
        const rig = new ItemRig(), mia = await rig.player(), tom = await rig.player(), {items, chest} = rig, answers = mia.world.resources.getOrCreate(ItemAnswers);
        items.make(rig.bagOf(mia.client.connectionId), {kind: "scrap", count: 25});
        items.make(rig.bagOf(tom.client.connectionId), {kind: "gem", count: 1});
        await rig.rig.run(ANSWER_TICKS);
        expect([shownBag(mia), shownBag(tom)]).toEqual(["20 scrap, 5 scrap, -", "1 gem, -, -"]);
        expect(tom.world.entityManager.getComponent(seen(tom, rig.shipOf(mia.client.connectionId), rig), ItemContainer)).toBe(undefined);
        expect(askToMoveItems(mia.world, {from: ownShip(mia), place: 0, to: ownShip(mia), toPlace: 2, count: 7})).toBe(true);
        expect(answers.isWaiting).toBe(true);
        await rig.rig.run(ANSWER_TICKS);
        expect([answers.isWaiting, answers.refusal, shownBag(mia)]).toEqual([false, undefined, "13 scrap, 5 scrap, 7 scrap"]);
        const toChest = {from: ownShip(mia), place: 2, to: seen(mia, chest, rig)};
        askToMoveItems(mia.world, toChest);
        await rig.rig.run(ANSWER_TICKS);
        expect(answers.refusal).toEqual({reason: "notAllowed", text: "You can't use that."});
        items.mayUse = (_, entity) => entity === chest ? undefined : "That belongs to somebody else.";
        askToMoveItems(mia.world, toChest);
        await rig.rig.run(ANSWER_TICKS);
        expect([answers.refusal, shownBag(mia), rig.containerOn(chest).countOf("scrap")]).toEqual([undefined, "13 scrap, 5 scrap, -", 7]);
        askToMoveItems(mia.world, {from: seen(mia, rig.shipOf(tom.client.connectionId), rig), place: 0, to: ownShip(mia)});
        await rig.rig.run(ANSWER_TICKS);
        expect([answers.refusal?.text, shownBag(tom), items.differences()]).toEqual(["That belongs to somebody else.", "1 gem, -, -", []]);
        mia.world.entityManager.addComponent(seen(mia, chest, rig), new ShownItem());
        items.useUp(rig.containerOn(chest), {kind: "scrap", count: 2});
        await rig.rig.run(ANSWER_TICKS);
        const shown = mia.world.entityManager.getComponent<ShownItem>(seen(mia, chest, rig), ShownItem);
        expect([shown?.kindIndex, shown?.count]).toEqual([0, 5]);
    });

    test("drops into a container that the game makes, and keeps it when the game has no place for it", async () => {
        const rig = new ItemRig(), mia = await rig.player(), {items} = rig, answers = mia.world.resources.getOrCreate(ItemAnswers), bag = rig.bagOf(mia.client.connectionId), bundles: ItemContainer[] = [];
        items.make(bag, {kind: "gem", count: 2});
        await rig.rig.run(ANSWER_TICKS);
        askToDropItems(mia.world, {from: ownShip(mia), place: 0});
        await rig.rig.run(ANSWER_TICKS);
        expect(answers.refusal).toEqual({reason: "cannotDrop", text: "You can't drop that here."});
        items.dropPlace = () => {
            const bundle = Object.assign(new ItemContainer(), {size: 1, accepts: bundles.length === 1 ? ["tool"] : []});
            items.open(bundle, `ground/${bundles.length}`);
            bundles.push(bundle);
            return bundle;
        };
        for (const place of [0, 1, 2]) {
            askToDropItems(mia.world, {from: ownShip(mia), place});
            await rig.rig.run(ANSWER_TICKS);
        }
        expect([bundles.map(bundle => bundle.countOf("gem")), shownBag(mia), answers.refusal?.reason, items.openKeys.filter(key => key.startsWith("ground")), items.differences()]).toEqual([[1, 0], "-, 1 gem, -", "notHere", ["ground/0"], []]);
        const chest = Object.assign(new ItemContainer(), {size: 1, accepts: ["tool"]});
        items.open(chest, "chest");
        items.dropPlace = () => chest;
        askToDropItems(mia.world, {from: ownShip(mia), place: 1});
        await rig.rig.run(ANSWER_TICKS);
        expect([answers.refusal?.reason, items.isOpen(chest), shownBag(mia)]).toEqual(["doesNotFit", true, "-, 1 gem, -"]);
    });

    test("has the bag again after a lost connection, and a new owner of the ghost sees only what is in it then", async () => {
        const rig = new ItemRig(), mia = await rig.player(), tom = await rig.player(), {items} = rig, id = mia.client.connectionId;
        items.make(rig.bagOf(id), {kind: "pipe", count: 4});
        await rig.rig.run(ANSWER_TICKS);
        mia.transport.cut();
        await rig.rig.run(3);
        items.useUp(rig.bagOf(id), {kind: "pipe"});
        await rig.rig.run(JOIN_TICKS * 3);
        expect([mia.client.state, shownBag(mia)]).toEqual([NetworkClientState.Connected, "3 pipe, -, -"]);
        const ship = rig.shipOf(id);
        rig.rig.server.world.entityManager.getComponent<GhostOwner>(ship, GhostOwner)!.connectionId = tom.client.connectionId;
        items.useUp(rig.containerOn(ship), {kind: "pipe", count: 2});
        await rig.rig.run(JOIN_TICKS);
        const bagAt = (player: RigPlayer) => player.world.entityManager.getComponent<ItemContainer>(seen(player, ship, rig), ItemContainer)!.places.map(({count}) => count);
        expect([bagAt(mia), bagAt(tom)]).toEqual([[], [1, 0, 0]]);
    });

    test("can't copy or break anything with requests of their own making", async () => {
        const rig = new ItemRig(), mia = await rig.player(), {items} = rig, bag = rig.bagOf(mia.client.connectionId), {client} = mia, random = (limit: number): number => Math.floor(Math.random() * limit);
        items.make(bag, {kind: "scrap", count: 30});
        items.make(bag, {kind: "pick", count: 1});
        items.mayUse = () => undefined;
        const ids = [0, 1, 2, 3, 99, 2 ** 40].map(id => id);
        for (let i = 0; i < TRIES; i++) {
            client.send(ITEM_REQUEST, {request: random(9), step: random(2) === 0 ? "move" : "drop", from: ids[random(6)], fromPart: random(3) === 0 ? "worn" : undefined, toPart: random(3) === 0 ? "bag" : undefined, place: random(5), to: random(3) === 0 ? undefined : ids[random(6)], toPlace: random(3) === 0 ? undefined : random(5), count: random(2) === 0 ? undefined : random(40)});
            await rig.rig.run(7);
        }
        expect([items.differences(), items.madeAndUsed("scrap"), items.changedFromOutside(), client.state]).toEqual([[], {made: 30, used: 0}, [], NetworkClientState.Connected]);
        const link = (client as unknown as {link: {send(payload: Uint8Array): void}}).link, bad = JSON.stringify({request: 1, step: "move", from: 1, place: -1, to: 1, count: 1.5});
        link.send(new Uint8Array([NetworkMessageKind.KindMessage, 250, ...new TextEncoder().encode(bad)]));
        await rig.rig.run(5);
        expect(client.state === NetworkClientState.Connected && client.session === 1).toBe(false);
    });
});

describe("what a player wears", () => {
    test("goes on and off by asking, and others see what it is, never its quality or what is in the bag", async () => {
        const rig = new ItemRig(), mia = await rig.player(), tom = await rig.player(), {items} = rig, ship = rig.shipOf(mia.client.connectionId), {entityManager} = rig.rig.server.world;
        entityManager.addComponents(ship, [Object.assign(new WornItems(), {named: [{name: "head", accepts: ["head"]}, {name: "hand", accepts: ["tool"]}]}), new ShownWornItems()]);
        items.open(entityManager.getComponent<WornItems>(ship, WornItems)!, "worn/mia");
        items.make(rig.bagOf(mia.client.connectionId), {kind: "pick", count: 1, quality: 3, maker: "secret-maker"});
        await rig.rig.run(ANSWER_TICKS);
        const seenByTom = seen(tom, ship, rig), answers = mia.world.resources.getOrCreate(ItemAnswers), wear = (toPlace?: number) => askToMoveItems(mia.world, {from: ownShip(mia), place: 0, to: ownShip(mia), toPart: ItemPart.Worn, toPlace});
        tom.world.entityManager.addComponent(seenByTom, new ShownWornItems());
        wear(0);
        await rig.rig.run(ANSWER_TICKS);
        expect(answers.refusal?.text).toBe("A pick can't go in there.");
        wear();
        await rig.rig.run(ANSWER_TICKS);
        const shown = tom.world.entityManager.getComponent<ShownWornItems>(seenByTom, ShownWornItems)!;
        expect([answers.refusal, shownBag(mia), shown.place0, shown.place1, tom.world.entityManager.getComponent(seenByTom, WornItems)]).toEqual([undefined, "-, -, -", -1, 2, undefined]);
        expect(mia.world.entityManager.getComponent<WornItems>(ownShip(mia), WornItems)!.at(1).quality).toBe(3);
        askToMoveItems(mia.world, {from: ownShip(mia), fromPart: ItemPart.Worn, place: 1, to: ownShip(mia)});
        await rig.rig.run(ANSWER_TICKS);
        expect([shownBag(mia), shown.place1, items.differences()]).toEqual(["1 pick, -, -", -1, []]);
    });
});

describe("the check of all items", () => {
    test("is quiet while they add up, and cries when they don't", async () => {
        const rig = new ItemRig(), {world} = rig.rig.server, chest = rig.containerOn(rig.chest);
        rig.items.make(chest, {kind: "gem", count: 1});
        const quiet = await capturedConsole(() => rig.rig.run(JOIN_TICKS));
        expect([quiet.errors, quiet.warnings]).toEqual([[], []]);
        chest.places = [...chest.places, chest.places[0]];
        const check = ItemCheckSystem;
        world.removeSystem(check);
        createSystems(world, [check], NetworkRoles.Server);
        const errors = consoleMessagesDuring("error", () => world.step());
        expect(errors.length).toBe(1);
        expect(errors[0].startsWith("THE ITEMS DON'T ADD UP: 2 gem of tier 1 exist instead of 1. These containers were changed without Items: chest.")).toBe(true);
    });
});
