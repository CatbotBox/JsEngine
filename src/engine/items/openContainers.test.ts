import {describe, expect, test} from "../testing/harness";
import type {Entity} from "../core";
import {GhostOwner} from "../network/ghostOwner";
import {NetworkClientState} from "../network/networkClient";
import {NetworkMessageKind} from "../network/networkMessages";
import {NetworkId} from "../network/networkId";
import {NetworkSettings} from "../network/networkSettings";
import {NetworkViewpoint} from "../network/networkViewpoint";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {itemKindsForTests} from "../testing/itemKindsForTests";
import {ItemRig, ownShip, seen} from "../testing/itemRig";
import type {RigPlayer} from "../testing/playerRig";
import {CONTAINER_REQUEST} from "./containerRequests";
import {ItemAnswers} from "./itemAnswers";
import {askToMoveItems} from "./itemRequests";
import {itemRows} from "./itemRows";
import {askToCloseContainer, askToOpenContainer, openContainersOf, openedContainer} from "./openContainers";

const ANSWER_TICKS = 20;
const LARGE_CHEST_PLACES = 400;
const TOO_FAR = "That's too far away.";
const SECRET_MAKER = "secret-maker";
const KINDS = itemKindsForTests();

class ChestRig extends ItemRig {
    public readonly near = new Set<number>();
    public asked = 0;

    public constructor() {
        super();
        this.items.mayUse = ({id}) => {
            this.asked++;
            return this.near.has(id) ? undefined : TOO_FAR;
        };
    }

    public async nearPlayer(): Promise<RigPlayer> {
        const player = await this.player();
        this.near.add(player.client.connectionId);
        return player;
    }

    public async opens(player: RigPlayer, chest: Entity = this.chest): Promise<void> {
        askToOpenContainer(player.world, seen(player, chest, this));
        await this.rig.run(ANSWER_TICKS);
    }

    public sees(player: RigPlayer, chest: Entity = this.chest): string {
        const container = openedContainer(player.world, seen(player, chest, this));
        return container === undefined ? "closed" : itemRows(container, KINDS).map(({text}) => text || "-").join(", ");
    }

    public privateBytesTo({client}: RigPlayer): Uint8Array[] {
        const {link} = this.rig.server.server.connectionWithId(client.connectionId)!, sent: Uint8Array[] = [], send = link.send.bind(link);
        link.send = payload => {
            if (payload[0] === NetworkMessageKind.PrivateState || Buffer.from(payload).includes(SECRET_MAKER)) sent.push(payload);
            send(payload);
        };
        return sent;
    }
}

function answersOf({world}: RigPlayer): ItemAnswers {
    return world.resources.getOrCreate(ItemAnswers);
}

describe("a container that isn't a player's own", () => {
    test("stays closed unless the game allows it, and an unknown one is refused in the same words as one that can't be opened", async () => {
        const rig = new ChestRig(), mia = await rig.player();
        rig.items.make(rig.containerOn(rig.chest), {kind: "gem", count: 1, maker: SECRET_MAKER});
        const bytes = rig.privateBytesTo(mia);
        await rig.opens(mia);
        expect([rig.sees(mia), answersOf(mia).refusal, openContainersOf(mia.world).lastEnd?.textOrNone, openContainersOf(mia.world).all.length]).toEqual(["closed", {reason: "notAllowed", text: TOO_FAR}, TOO_FAR, 0]);
        rig.items.mayUse = undefined;
        await rig.opens(mia);
        const refused = answersOf(mia).refusal, known = rig.rig.server.world.entityManager.getComponent<NetworkId>(rig.chest, NetworkId)!.id;
        rig.items.mayUse = () => undefined;
        for (const at of [0, 77_777, 2 ** 45]) {
            mia.client.send(CONTAINER_REQUEST, {request: 50, wish: "open", at, part: undefined});
            await rig.rig.run(ANSWER_TICKS);
            expect(answersOf(mia).refusal).toEqual(refused);
        }
        mia.client.send(CONTAINER_REQUEST, {request: 51, wish: "open", at: known, part: "worn"});
        await rig.rig.run(ANSWER_TICKS);
        expect([answersOf(mia).refusal, refused?.text, bytes.length]).toEqual([refused, "You can't use that.", 0]);
    });

    test("is seen live by everybody who has it open, and by nobody else", async () => {
        const rig = new ChestRig(), mia = await rig.nearPlayer(), tom = await rig.nearPlayer(), eve = await rig.nearPlayer(), chest = rig.containerOn(rig.chest), toEve = rig.privateBytesTo(eve);
        rig.items.make(chest, {kind: "scrap", count: 9, maker: SECRET_MAKER});
        await rig.opens(mia);
        await rig.opens(tom);
        expect([rig.sees(mia), rig.sees(tom), rig.sees(eve)]).toEqual(["9 pieces of scrap, -", "9 pieces of scrap, -", "closed"]);
        askToMoveItems(mia.world, {from: seen(mia, rig.chest, rig), place: 0, to: ownShip(mia), count: 4});
        await rig.rig.run(ANSWER_TICKS);
        expect([rig.sees(mia), rig.sees(tom), rig.bagOf(mia.client.connectionId).countOf("scrap")]).toEqual(["5 pieces of scrap, -", "5 pieces of scrap, -", 4]);
        askToMoveItems(tom.world, {from: seen(tom, rig.chest, rig), place: 0, to: ownShip(tom)});
        askToMoveItems(mia.world, {from: ownShip(mia), place: 0, to: seen(mia, rig.chest, rig), toPlace: 1});
        await rig.rig.run(ANSWER_TICKS);
        expect([rig.sees(mia), rig.sees(tom), rig.items.differences(), toEve.length]).toEqual(["-, 4 pieces of scrap", "-, 4 pieces of scrap", [], 0]);
    });

    test("gives a stack to one of two who grab it at once, and tells the other, also when something else is in the place by then", async () => {
        const rig = new ChestRig(), mia = await rig.nearPlayer(), tom = await rig.nearPlayer(), {items} = rig, chest = rig.containerOn(rig.chest), bags = [mia, tom].map(({client}) => rig.bagOf(client.connectionId));
        items.make(chest, {kind: "pipe", count: 3});
        await rig.opens(mia);
        await rig.opens(tom);
        for (const player of [mia, tom]) askToMoveItems(player.world, {from: seen(player, rig.chest, rig), place: 0, to: ownShip(player)});
        await rig.rig.run(ANSWER_TICKS);
        expect([bags.map(bag => bag.countOf("pipe")).sort(), [mia, tom].map(player => answersOf(player).refusal?.text).sort()]).toEqual([[0, 3], ["That isn't there any more.", undefined]]);
        items.make(chest, {kind: "gem", count: 1});
        await rig.rig.run(ANSWER_TICKS);
        items.together(() => items.useUp(chest, {kind: "gem"}) ?? items.make(chest, {kind: "scrap", count: 2}));
        askToMoveItems(mia.world, {from: seen(mia, rig.chest, rig), place: 0, to: ownShip(mia)});
        await rig.rig.run(ANSWER_TICKS);
        expect([answersOf(mia).refusal?.reason, chest.countOf("scrap"), rig.sees(mia)]).toEqual(["notHere", 2, "2 pieces of scrap, -"]);
        askToMoveItems(mia.world, {from: seen(mia, rig.chest, rig), place: 0, to: ownShip(mia), count: 9});
        await rig.rig.run(ANSWER_TICKS);
        expect(answersOf(mia).refusal?.text).toBe("There aren't that many there any more.");
    });

    test("closes at once when they close it, walk away, or the container goes, and not one more byte comes", async () => {
        const rig = new ChestRig(), mia = await rig.nearPlayer(), {items} = rig, chest = rig.containerOn(rig.chest), {connectionId} = mia.client, opened = openContainersOf(mia.world);
        const change = async (): Promise<number> => {
            await rig.rig.run(ANSWER_TICKS);
            const bytes = rig.privateBytesTo(mia);
            items.make(chest, {kind: "scrap", count: 1, maker: SECRET_MAKER});
            await rig.rig.run(ANSWER_TICKS);
            return bytes.length;
        };
        await rig.opens(mia);
        expect(await change() > 0).toBe(true);
        askToCloseContainer(mia.world, seen(mia, rig.chest, rig));
        expect([rig.sees(mia), await change()]).toEqual(["closed", 0]);
        await rig.opens(mia);
        expect(rig.sees(mia)).toBe("2 pieces of scrap, -");
        rig.near.delete(connectionId);
        await rig.rig.run(ANSWER_TICKS);
        expect([rig.sees(mia), opened.lastEnd?.textOrNone, await change(), mia.world.entityManager.getComponent(seen(mia, rig.chest, rig), chest.constructor as never)]).toEqual(["closed", TOO_FAR, 0, {size: 6, accepts: [], named: [], mostWeight: 0, places: [], key: ""}]);
        rig.near.add(connectionId);
        await rig.opens(mia);
        items.close(chest);
        await rig.rig.run(ANSWER_TICKS);
        expect([rig.sees(mia), opened.lastEnd?.textOrNone]).toEqual(["closed", "You can't use that."]);
        items.open(chest, "chest");
        await rig.opens(mia);
        expect(opened.all.length).toBe(1);
        items.discard(chest);
        rig.rig.server.world.entityManager.destroyEntity(rig.chest);
        await rig.rig.run(ANSWER_TICKS);
        expect([opened.all.length, mia.client.state, items.differences()]).toEqual([0, NetworkClientState.Connected, []]);
    });

    test("is closed after a lost connection until it is opened again", async () => {
        const rig = new ChestRig(), mia = await rig.nearPlayer(), chest = rig.containerOn(rig.chest);
        rig.items.make(chest, {kind: "gem", count: 1, maker: SECRET_MAKER});
        await rig.opens(mia);
        mia.transport.cut();
        await rig.rig.run(3);
        expect(openContainersOf(mia.world).all.length).toBe(0);
        const bytes: Uint8Array[] = [];
        await rig.rig.run(ANSWER_TICKS * 6);
        bytes.push(...rig.privateBytesTo(mia));
        rig.items.make(chest, {kind: "scrap", count: 1, maker: SECRET_MAKER});
        await rig.rig.run(ANSWER_TICKS);
        expect([mia.client.state, mia.client.session > 1, rig.sees(mia), openContainersOf(mia.world).all.length, bytes.length]).toEqual([NetworkClientState.Connected, true, "closed", 0, 0]);
        await rig.opens(mia);
        expect(rig.sees(mia)).toBe("a gem, a piece of scrap");
    });

    test("of several hundred places comes whole and then only as changes", async () => {
        const rig = new ChestRig(), mia = await rig.nearPlayer(), market = rig.spawnContainer("market", LARGE_CHEST_PLACES), stall = rig.containerOn(market);
        for (let index = 0; index < LARGE_CHEST_PLACES; index++) rig.items.make(stall, {kind: "pick", count: 1, maker: `maker ${index}`});
        await rig.rig.run(ANSWER_TICKS);
        const sent = rig.privateBytesTo(mia);
        await rig.opens(mia, market);
        const whole = sent.reduce((sum, {length}) => sum + length, 0), parts = sent.length, shown = openedContainer(mia.world, seen(mia, market, rig))!;
        expect([shown.places.length, shown.at(399).maker, itemRows(shown, KINDS)[399].shareOfUsesLeft, parts > 2, whole > 40_000]).toEqual([LARGE_CHEST_PLACES, "maker 399", 1, true, true]);
        askToCloseContainer(mia.world, seen(mia, market, rig));
        await rig.rig.run(ANSWER_TICKS);
        askToOpenContainer(mia.world, seen(mia, market, rig));
        const placesSeen = new Set<number | undefined>();
        for (let tick = 0; tick < ANSWER_TICKS; tick++) {
            await rig.rig.run(1);
            placesSeen.add(openedContainer(mia.world, seen(mia, market, rig))?.places.length);
        }
        expect([...placesSeen]).toEqual([undefined, LARGE_CHEST_PLACES]);
        const before = sent.length;
        rig.items.wear(stall, 200);
        await rig.rig.run(ANSWER_TICKS);
        expect([sent.length - before, sent.at(-1)!.length < 100, openedContainer(mia.world, seen(mia, market, rig))!.at(200).usesLeft]).toEqual([1, true, 2]);
    });

    test("closes when it is too far away for the player to have it at all, and then can't be told from one that isn't there", async () => {
        const rig = new ChestRig(), mia = await rig.nearPlayer(), {world, server} = rig.rig.server, chestId = world.entityManager.getComponent<NetworkId>(rig.chest, NetworkId)!.id;
        world.getOrCreateSystem(LocalToWorldSystem);
        world.resources.getOrCreate(NetworkSettings).relevancyRadiusUnits = 50;
        world.entityManager.addComponent(server.connectionWithId(mia.client.connectionId)!.entity, new NetworkViewpoint(rig.shipOf(mia.client.connectionId)));
        await rig.opens(mia);
        expect(rig.sees(mia)).toBe("-, -");
        world.entityManager.getComponent<LocalPosition>(rig.chest, LocalPosition)!.x = 5000;
        await rig.rig.run(ANSWER_TICKS);
        expect([openContainersOf(mia.world).all.length, server.connectionWithId(mia.client.connectionId) === undefined]).toEqual([0, false]);
        mia.client.send(CONTAINER_REQUEST, {request: 90, wish: "open", at: chestId, part: undefined});
        await rig.rig.run(ANSWER_TICKS);
        expect(answersOf(mia).refusal?.text).toBe("You can't use that.");
    });

    test("is one of only a few, and asking again and again is not answered without end", async () => {
        const rig = new ChestRig(), mia = await rig.nearPlayer(), chests = Array.from({length: 5}, (_, index) => rig.spawnContainer(`more/${index}`, 1));
        await rig.rig.run(ANSWER_TICKS);
        for (const chest of chests) await rig.opens(mia, chest);
        expect([chests.map(chest => rig.sees(mia, chest)), answersOf(mia).refusal?.text]).toEqual([["-", "-", "-", "-", "closed"], "You can't look into more at once."]);
        askToCloseContainer(mia.world, seen(mia, chests[0], rig));
        await rig.opens(mia, chests[4]);
        expect(rig.sees(mia, chests[4])).toBe("-");
        const tries = Array.from({length: 40}, () => askToOpenContainer(mia.world, seen(mia, rig.chest, rig)));
        expect(tries.filter(Boolean).length < 12).toBe(true);
    });

    test("closes when it goes to another owner's hands only if the game says so", async () => {
        const rig = new ChestRig(), mia = await rig.nearPlayer(), tom = await rig.nearPlayer(), ship = rig.shipOf(mia.client.connectionId), bag = rig.containerOn(ship);
        rig.items.make(bag, {kind: "gem", count: 1});
        await rig.opens(tom, ship);
        expect(rig.sees(tom, ship)).toBe("a gem, -, -");
        rig.rig.server.world.entityManager.getComponent<GhostOwner>(ship, GhostOwner)!.connectionId = tom.client.connectionId;
        await rig.rig.run(ANSWER_TICKS);
        rig.near.delete(tom.client.connectionId);
        rig.items.make(bag, {kind: "scrap", count: 2});
        await rig.rig.run(ANSWER_TICKS);
        expect(rig.sees(tom, ship)).toBe("a gem, 2 pieces of scrap, -");
    });
});
