import {App, createSystems, EntityQuery, NetworkRoles} from "../../src/engine/core";
import type {DebugWorld, Entity, World} from "../../src/engine/core";
import {Input, Key} from "../../src/engine/input";
import {clientReceiveLimitsOf, GhostOwner, NETWORK_SYSTEMS, NetworkClient, networkLinkSettingsOf, NetworkServer, NetworkStats} from "../../src/engine/network";
import {MemorySavedWorldStore, SavedWorld, SavedWorldPlace} from "../../src/engine/savedWorlds";
import type {SchemaEntry} from "../../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {backendTypeNames} from "../../src/toolchain/generate/reachability";
import {CraftingConfig, MmoConfig} from "../../demo/mmo/generated/resources";
import {ITEM_COLLECTIONS, ItemKinds, Items, ShownWornItems} from "../../src/engine/items";
import {ItemId} from "../../demo/mmo/scripts/belongings/itemNames";
import {belongingsOf} from "../../demo/mmo/scripts/belongings/ownBelongings";
import {LandTiles} from "../../demo/mmo/scripts/land/landTiles";
import {CraftWork, WornEffects} from "../../demo/mmo/scripts/crafting/craftComponents";
import {pendingWorkSettled, ScriptedInput} from "../support/demoFrameHashScripts";
import {startCellsDemo, MMO_PROJECT} from "../support/demoProjects";
import {expect, finishTest, NETWORK_WARNINGS, recordConsole} from "../support/integrationReport";
import {CRAFTER_JOB, pegOf, workerOf} from "../support/mmoGatherer";
import {workSpotsOf} from "../support/mmoPlaces";
import {sleep} from "../support/waiting";
import {keysTowards, ScriptedWalk, wayBetween} from "../support/mmoWalk";
import type {Spot} from "../support/mmoWalk";

const NETWORK_SEED = 20270105;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const ROUND_TRIP_150_MS: MemoryNetworkConditions = {oneWayLatencyMs: 75, jitterMs: 10, lossFraction: 0, retransmitDelayMs: 0};
const TERMINAL_SIZE = {columns: 80, rows: 24};
const ANY_FREE_PORT = 0;
const SETTLE_TICKS = 2 * TICKS_PER_SECOND;
const SAVE_TRY_MS = 100;
const SAVE_TRIES = 25;
const MOST_TICKS = 120 * TICKS_PER_SECOND;
const CORRECTIONS_AT_MOST = 3;
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];

const CRAFTER = "crafter";
const AT_PEG_UNITS = 2;
const PRESS_EVERY_TICKS = 20;
const PRESSED_TICKS = 4;
const LEAST_BOOT_GAIN = 1.08;
const SCRAP_AT_FIRST = 60;
const SCRAP_EACH_PLATE = 5;
const PLATES_WANTED = 8;
const JACKET_PLATES = 4;
const JACKET_SCRAP = 10;
const JACKET_CHOICE = 3;
const BOOTS_CHOICE = 4;
const HALF_DONE = 100;
const PLATE_ID = "plate";
const JACKET_ID = "plateJacket";
const BOOTS_ID = "springBoots";
const CLOTHES = 1;
const SHOES = 2;
const WALK_RACE_TICKS = TICKS_PER_SECOND;

recordConsole({forbiddenWarnings: NETWORK_WARNINGS});

interface Player {
    readonly world: DebugWorld;
    readonly client: NetworkClient;
    readonly keys: ScriptedInput;
    readonly terminal: MemoryTerminal;
}

const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: ROUND_TRIP_150_MS});
const players: Player[] = [];

function projectPlatform(): MemoryPlatform {
    const {files, inflate} = nodePlatform();
    return new MemoryPlatform({fileSource: files, inflate});
}

async function startServer(store: MemorySavedWorldStore): Promise<{readonly world: World, readonly url: string}> {
    const world = new App({platform: projectPlatform()}).createWorld();
    world.resources.insert(new SavedWorldPlace(store));
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await MMO_PROJECT.startProject(world, {directory: MMO_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    const listener = world.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now, clientReceiveLimitsOf(world));
    return {world, url: memoryNetworkUrl(listener.port)};
}

async function startPlayer(url: string): Promise<Player> {
    const world = new App({platform: projectPlatform()}).createDebugWorld(), terminal = new MemoryTerminal(TERMINAL_SIZE), client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    client.connect(url);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), MMO_PROJECT);
    const player = {world, client, keys: new ScriptedInput(world.resources.getOrCreate(Input)), terminal};
    players.push(player);
    return player;
}

async function step(server: World): Promise<void> {
    network.advance(TICK_MS);
    for (const world of [server, ...players.map(({world: each}) => each)]) world.step(TICK_MS);
    for (const {terminal} of players) terminal.clear();
    await pendingWorkSettled();
}

async function until(server: World, isDone: () => boolean, eachTick: () => void = () => undefined, mostTicks: number = MOST_TICKS): Promise<number> {
    for (let tick = 0; tick < mostTicks; tick++) {
        if (isDone()) return tick;
        eachTick();
        await step(server);
    }
    return mostTicks;
}

const NEVER = (): boolean => false;

async function walkTo(server: World, player: Player, goal: Spot): Promise<void> {
    const here = (): Spot => workerOf(player.world, player.client.connectionId)!, walk = new ScriptedWalk(wayBetween(server, here(), goal));
    let isThere = false;
    await until(server, () => isThere, () => {
        isThere = walk.step(here(), player.keys);
    });
    expect(isThere, `a way leads to ${goal.x}, ${goal.y}`);
}

function personOf(world: World, owner: number): Entity {
    const query = new EntityQuery(world, [GhostOwner, CraftWork]);
    let person: Entity | undefined;
    query.stream({read: {by: GhostOwner}}, {includeEntity: true}).forEach(({entity, by}) => {
        if (by.connectionId === owner) person = entity;
    });
    query.dispose();
    if (person === undefined) throw new Error(`nobody belongs to connection ${owner}`);
    return person;
}

function craftOf(world: World, owner: number): CraftWork {
    return world.entityManager.getComponent<CraftWork>(personOf(world, owner), CraftWork)!;
}

function countOf(world: World, owner: number, item: string): number {
    return belongingsOf(world, personOf(world, owner))?.bag.countOf(item) ?? 0;
}

function materialOf(world: World, owner: number): number {
    return countOf(world, owner, ItemId.Scrap) + countOf(world, owner, PLATE_ID) * SCRAP_EACH_PLATE;
}

async function choose(server: World, {keys, client}: Player, recipe: number): Promise<void> {
    await until(server, () => craftOf(server, client.connectionId).recipe === recipe, () => keys.hold(server.time.tickCount % PRESS_EVERY_TICKS < PRESSED_TICKS ? [Key.R] : []), SETTLE_TICKS * 2);
    keys.hold([]);
    await until(server, NEVER, undefined, TICKS_PER_SECOND / 2);
}

async function putOn(server: World, {client}: Player, item: string, place: number): Promise<void> {
    const {bag, worn} = belongingsOf(server, personOf(server, client.connectionId))!, from = bag.places.findIndex(({kind}) => kind === item);
    expect(server.resources.get(Items).move({from: bag, place: from, to: worn, toPlace: place}) === undefined, `${item} can be put on`);
    await until(server, NEVER, undefined, SETTLE_TICKS);
}

async function walkedRight(server: World, {world, client, keys}: Player): Promise<number> {
    const x = (): number => workerOf(server, client.connectionId)!.x;
    await until(server, NEVER, undefined, TICKS_PER_SECOND);
    const before = x();
    await until(server, NEVER, () => keys.hold([Key.D]), WALK_RACE_TICKS);
    keys.hold([]);
    await until(server, NEVER, undefined, TICKS_PER_SECOND);
    expect(workerOf(world, client.connectionId)!.x === x(), "the walk ends at the same place for the player and the server");
    return x() - before;
}

async function main(): Promise<void> {
    const store = new MemorySavedWorldStore(), server = await startServer(store), crafter = await startPlayer(server.url), other = await startPlayer(server.url);
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    const id = crafter.client.connectionId, {rack, smelter, bench} = workSpotsOf(server.world), peg = pegOf(server.world, CRAFTER);
    await walkTo(server.world, crafter, rack);
    await until(server.world, () => workerOf(server.world, id)?.job === CRAFTER_JOB, () => {
        const {x, y} = workerOf(crafter.world, id)!, distance = Math.hypot(peg.x - x, peg.y - y);
        crafter.keys.hold(distance > AT_PEG_UNITS && Math.abs(peg.x - x) > 1 ? keysTowards({x: Math.sign(peg.x - x), y: 0}) : server.world.time.tickCount % PRESS_EVERY_TICKS < PRESSED_TICKS ? [Key.E] : []);
    }, SETTLE_TICKS * 2);
    crafter.keys.hold([]);
    expect(workerOf(server.world, id)?.job === CRAFTER_JOB, "the hammer from the rack makes a Crafter");
    const walked = await walkedRight(server.world, crafter), items = server.world.resources.get(Items);
    expect(items.make(belongingsOf(server.world, personOf(server.world, id))!.bag, {kind: ItemId.Scrap, count: SCRAP_AT_FIRST}) === undefined, "the bag holds the scrap");
    await walkTo(server.world, crafter, smelter);
    for (const keys of [[Key.W], [Key.W, Key.A], [Key.D], [Key.W, Key.D], [Key.A]]) await until(server.world, NEVER, () => crafter.keys.hold(keys), TICKS_PER_SECOND);
    crafter.keys.hold([]);
    await until(server.world, NEVER, undefined, TICKS_PER_SECOND);
    const beside = workerOf(server.world, id)!;
    expect(server.world.resources.get(LandTiles).hasRoomAt(beside.x, beside.y, server.world.resources.get(MmoConfig).walk.bodyRadiusUnits), `pushing around between the smelter and the house never ends in its wall (${beside.x}, ${beside.y})`);
    await walkTo(server.world, crafter, smelter);
    const smeltTicks = await until(server.world, () => countOf(server.world, id, PLATE_ID) >= PLATES_WANTED, () => crafter.keys.hold([Key.E]));
    crafter.keys.hold([]);
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    expect(countOf(server.world, id, PLATE_ID) === PLATES_WANTED && materialOf(server.world, id) === SCRAP_AT_FIRST, `holding the button smelts ${PLATES_WANTED} plates in ${Math.round(smeltTicks / TICKS_PER_SECOND)} seconds, for ${SCRAP_EACH_PLATE} scrap each`);
    expect(countOf(crafter.world, id, PLATE_ID) === PLATES_WANTED, "the player sees the same plates");

    await walkTo(server.world, crafter, bench);
    await choose(server.world, crafter, JACKET_CHOICE);
    const jacketTicks = await until(server.world, () => countOf(server.world, id, JACKET_ID) === 1, () => crafter.keys.hold([Key.E]));
    crafter.keys.hold([]);
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    expect(countOf(server.world, id, PLATE_ID) === PLATES_WANTED - JACKET_PLATES && countOf(server.world, id, ItemId.Scrap) === SCRAP_AT_FIRST - PLATES_WANTED * SCRAP_EACH_PLATE - JACKET_SCRAP, `a jacket takes ${Math.round(jacketTicks / TICKS_PER_SECOND)} seconds at the bench and uses its material once`);
    const corrections = crafter.world.resources.get(NetworkStats).mispredictionCount;
    expect(corrections <= CORRECTIONS_AT_MOST, `crafting at a round trip of 150 ms needed ${corrections} corrections`);
    await putOn(server.world, crafter, JACKET_ID, CLOTHES);
    const jacketKind = server.world.resources.get(ItemKinds).indexOf(JACKET_ID);
    expect(other.world.entityManager.getComponent<ShownWornItems>(personOf(other.world, id), ShownWornItems)?.place1 === jacketKind, "other players see the jacket");
    expect(belongingsOf(server.world, personOf(server.world, id))!.bag.mostWeight > server.world.resources.get(CraftingConfig).carriesAtFirst, "its pockets carry more");

    await choose(server.world, crafter, BOOTS_CHOICE);
    await until(server.world, () => countOf(server.world, id, BOOTS_ID) === 1, () => crafter.keys.hold([Key.E]));
    crafter.keys.hold([]);
    await putOn(server.world, crafter, BOOTS_ID, SHOES);
    await walkTo(server.world, crafter, rack);
    const faster = await walkedRight(server.world, crafter);
    expect(faster > walked * LEAST_BOOT_GAIN && crafter.world.entityManager.getComponent<WornEffects>(personOf(crafter.world, id), WornEffects)!.pacePercent > 0, `with spring boots a second of walking goes ${faster.toFixed(1)} instead of ${walked.toFixed(1)} units`);

    await walkTo(server.world, crafter, bench);
    expect(items.make(belongingsOf(server.world, personOf(server.world, id))!.bag, {kind: PLATE_ID, count: 3}) === undefined, "there are plates for one more tool");
    await until(server.world, () => craftOf(server.world, id).done >= HALF_DONE, () => crafter.keys.hold([Key.E]));
    const before = [PLATE_ID, ItemId.Scrap].map(item => countOf(server.world, id, item)).join();
    crafter.keys.hold([]);
    for (let tries = 0; tries < SAVE_TRIES; tries++) {
        await sleep(SAVE_TRY_MS);
        await step(server.world);
    }
    for (const {world} of players) world.stop();
    players.length = 0;

    const later = await startServer(store);
    await until(later.world, NEVER, undefined, SETTLE_TICKS);
    const kept = later.world.resources.get(Items);
    expect(kept.differences().length === 0 && kept.copiedIds().length === 0, `a server that went away in the middle of a piece has kept every item once: ${JSON.stringify(kept.differences())}`);
    expect(before.length > 0 && !later.world.resources.get(SavedWorld).entries(ITEM_COLLECTIONS[0]).every(([, stacks]) => stacks.every(({kind}) => kind !== PLATE_ID)), "and the plates of the unfinished piece are still there");
    later.world.stop();
    server.world.stop();
    finishTest("mmo craft integration test");
}

void main();
