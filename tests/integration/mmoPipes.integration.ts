import {App, createSystems, EntityQuery, NetworkRoles} from "../../src/engine/core";
import type {DebugWorld, World} from "../../src/engine/core";
import {Input, Key} from "../../src/engine/input";
import {ItemContainer, Items} from "../../src/engine/items";
import {clientReceiveLimitsOf, GhostOwner, NETWORK_SYSTEMS, NetworkClient, networkLinkSettingsOf, NetworkServer, NetworkStats} from "../../src/engine/network";
import {MemorySavedWorldStore, SavedWorldPlace} from "../../src/engine/savedWorlds";
import type {SchemaEntry} from "../../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {TileMap} from "../../src/engine/tileMaps";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {backendTypeNames} from "../../src/toolchain/generate/reachability";
import {CRAFTS} from "../../demo/mmo/scripts/jobs/gatherSystem";
import {BotCare} from "../../demo/mmo/scripts/jobs/bots/gathererBot";
import {PipesConfig} from "../../demo/mmo/generated/resources";
import {ItemId} from "../../demo/mmo/scripts/belongings/itemNames";
import {steamHelps} from "../../demo/mmo/scripts/pipes/steamHelp";
import {PipeHand, PipePart, PipeShape, PipeWorkStage} from "../../demo/mmo/scripts/pipes/pipeComponents";
import {pendingWorkSettled, ScriptedInput} from "../support/demoFrameHashScripts";
import {startCellsDemo, MMO_PROJECT} from "../support/demoProjects";
import {expect, finishTest, NETWORK_WARNINGS, recordConsole} from "../support/integrationReport";
import {buildAStep, CROSSING_PIPES, GATE_PIPES, GATE_WORK, pipePlacesIn, pipeWorkIn} from "../support/mmoBuilder";
import {BUILDER_JOB, gatherAStep, GATHERER_JOB, workerOf} from "../support/mmoGatherer";
import {workSpotsOf} from "../support/mmoPlaces";
import {sleep} from "../support/waiting";
import {ScriptedWalk, wayBetween} from "../support/mmoWalk";
import type {Spot} from "../support/mmoWalk";

const NETWORK_SEED = 20270104;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const ROUND_TRIP_150_MS: MemoryNetworkConditions = {oneWayLatencyMs: 75, jitterMs: 10, lossFraction: 0, retransmitDelayMs: 0};
const TERMINAL_SIZE = {columns: 80, rows: 24};
const ANY_FREE_PORT = 0;
const SETTLE_TICKS = 2 * TICKS_PER_SECOND;
const SAVE_TRY_MS = 100;
const SAVE_TRIES = 25;
const MOST_TICKS = 120 * TICKS_PER_SECOND;
const BREAKS_SOON_MS = 100;
const LEAK_TICKS = 3 * TICKS_PER_SECOND;
const CORRECTIONS_AT_MOST = 3;
const STREAM = {column: 226, row: 149};
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];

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

function isOpenTile(world: World, {column, row}: typeof STREAM): boolean {
    const maps = new EntityQuery(world, [TileMap]), map = maps.tryGetSingleton({map: TileMap})!.map as TileMap, isOpen = map.tileIn(column, row)?.solid === false;
    maps.dispose();
    return isOpen;
}

async function walkTo(server: World, player: Player, goal: Spot): Promise<void> {
    const here = (): Spot => workerOf(player.world, player.client.connectionId)!, walk = new ScriptedWalk(wayBetween(server, here(), goal));
    let isThere = false;
    await until(server, () => isThere, () => {
        isThere = walk.step(here(), player.keys);
    });
    expect(isThere, `a way leads to ${goal.x}, ${goal.y}`);
}

function belongingsIn(world: World, owner: number): ItemContainer {
    const query = new EntityQuery(world, [GhostOwner, ItemContainer, PipeHand]);
    let bag: ItemContainer | undefined;
    query.stream({read: {by: GhostOwner}}, {includeEntity: true}).forEach(({entity, by}) => {
        if (by.connectionId === owner) bag = world.entityManager.getComponent<ItemContainer>(entity, ItemContainer);
    });
    query.dispose();
    if (bag === undefined) throw new Error(`connection ${owner} has no bag`);
    return bag;
}

async function main(): Promise<void> {
    const store = new MemorySavedWorldStore(), server = await startServer(store), gatherer = await startPlayer(server.url), builder = await startPlayer(server.url);
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    const {rack, crossingHeaps, crossing, crate} = workSpotsOf(server.world);
    for (const player of players) await walkTo(server.world, player, rack);
    await until(server.world, () => workerOf(server.world, gatherer.client.connectionId)?.job === GATHERER_JOB && workerOf(server.world, builder.client.connectionId)?.job === BUILDER_JOB, () => {
        gatherAStep(gatherer.world, gatherer.keys, BotCare.HitsTheGlint);
        buildAStep(builder.world, builder.keys);
    }, SETTLE_TICKS);
    await walkTo(server.world, gatherer, crossingHeaps);
    await walkTo(server.world, builder, crossing);
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    expect(pipePlacesIn(builder.world).length === pipePlacesIn(server.world).length && pipeWorkIn(builder.world)?.stage === PipeWorkStage.Broken, `everybody sees the broken part, with ${CROSSING_PIPES.length} gaps`);
    expect(!isOpenTile(server.world, STREAM), "the way behind it is closed");

    const needed = CROSSING_PIPES.length, piecesOf = (): number => workerOf(server.world, workerId())?.gathered.pipePieces ?? 0, workerId = (): number => gatherer.client.connectionId;
    const gatherTicks = await until(server.world, () => piecesOf() >= needed, () => gatherAStep(gatherer.world, gatherer.keys, BotCare.HitsTheGlint));
    expect(piecesOf() >= needed, `a Gatherer found ${piecesOf()} pipe pieces in ${Math.round(gatherTicks / TICKS_PER_SECOND)} seconds`);
    await walkTo(server.world, gatherer, crate);
    await until(server.world, () => piecesOf() === 0, () => gatherer.keys.hold([Key.E]), SETTLE_TICKS);
    gatherer.keys.hold([]);
    expect((pipeWorkIn(server.world)?.pieces ?? 0) >= needed, `and put them into the crate for others: ${pipeWorkIn(server.world)?.pieces}`);

    const wrong = CROSSING_PIPES.map(pipe => pipe.shape === PipeShape.Bend ? {...pipe, turns: 2} : pipe);
    const buildTicks = await until(server.world, () => pipeWorkIn(server.world)?.stage === PipeWorkStage.Steaming, () => buildAStep(builder.world, builder.keys, wrong));
    builder.keys.hold([]);
    await until(server.world, NEVER, undefined, LEAK_TICKS);
    expect(pipeWorkIn(server.world)?.stage === PipeWorkStage.Steaming, `a Builder laid them from the crate and opened the valve in ${Math.round(buildTicks / TICKS_PER_SECOND)} seconds; two bends leak, so it doesn't wake`);
    expect(pipePlacesIn(server.world).some(({part, steamTick}) => part === PipePart.Inlet && steamTick !== 0) === false, "no steam gets past a bend that is turned the wrong way");

    await until(server.world, () => pipeWorkIn(server.world)?.stage === PipeWorkStage.Awake, () => buildAStep(builder.world, builder.keys));
    builder.keys.hold([]);
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    expect([server.world, gatherer.world, builder.world].every(world => pipeWorkIn(world)?.stage === PipeWorkStage.Awake), "with the leaks closed the part wakes, for everybody");
    expect([server.world, gatherer.world, builder.world].every(world => isOpenTile(world, STREAM)), "its bridge opens the way for everybody");
    expect(pipePlacesIn(server.world).every(({isLocked}) => isLocked), "finished work is locked");
    const shapesIn = (world: World): string => pipePlacesIn(world).map(({column, row, shape, turns}) => [column, row, shape, turns].join()).sort().join(";");
    expect(shapesIn(builder.world) === shapesIn(server.world) && shapesIn(gatherer.world) === shapesIn(server.world), "every player sees the same pipes");
    const {works} = server.world.resources.get(PipesConfig), [crossingPlan] = works, lasts = crossingPlan.breaksAfterMs;
    expect(steamHelps(server.world, crossingPlan.helps) && steamHelps(gatherer.world, crossingPlan.helps), "while it is awake its steam helps the Gatherers");
    crossingPlan.breaksAfterMs = BREAKS_SOON_MS;
    await until(server.world, () => pipeWorkIn(server.world)?.stage !== PipeWorkStage.Awake, undefined, SETTLE_TICKS);
    crossingPlan.breaksAfterMs = lasts;
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    const emptyIn = (world: World): number => pipePlacesIn(world).filter(({part, shape}) => part === PipePart.Gap && shape === PipeShape.None).length;
    expect(emptyIn(server.world) === crossingPlan.breaksPipes && emptyIn(gatherer.world) === crossingPlan.breaksPipes, `after a time ${crossingPlan.breaksPipes} of its pipes break, for everybody`);
    expect([server.world, gatherer.world, builder.world].every(world => isOpenTile(world, STREAM)) && !steamHelps(server.world, crossingPlan.helps), "the bridge stays, so nobody is cut off; only the help of the steam is gone");
    const builderBag = belongingsIn(server.world, builder.client.connectionId);
    expect(server.world.resources.get(Items).make(builderBag, {kind: ItemId.PipePiece, count: crossingPlan.breaksPipes}) === undefined, "the Builder brings new pipe pieces");
    const repairTicks = await until(server.world, () => pipeWorkIn(server.world)?.stage === PipeWorkStage.Awake, () => buildAStep(builder.world, builder.keys));
    builder.keys.hold([]);
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    expect(pipeWorkIn(gatherer.world)?.stage === PipeWorkStage.Awake && steamHelps(server.world, crossingPlan.helps), `and repairs it in ${Math.round(repairTicks / TICKS_PER_SECOND)} seconds`);
    await walkTo(server.world, builder, rack);
    expect(server.world.resources.get(Items).make(builderBag, {kind: ItemId.PipePiece, count: GATE_PIPES.length}) === undefined, "the Builder carries pipe pieces to the town gate");
    const gateTicks = await until(server.world, () => pipeWorkIn(server.world, GATE_WORK)?.stage === PipeWorkStage.Awake, () => buildAStep(builder.world, builder.keys, GATE_PIPES, GATE_WORK));
    builder.keys.hold([]);
    await until(server.world, NEVER, undefined, SETTLE_TICKS);
    expect([server.world, gatherer.world, builder.world].every(world => pipeWorkIn(world, GATE_WORK)?.stage === PipeWorkStage.Awake && steamHelps(world, CRAFTS)), `the town gate wakes in ${Math.round(gateTicks / TICKS_PER_SECOND)} seconds, right beside the tool rack, and helps the Crafters`);
    expect(pipeWorkIn(server.world)?.stage === PipeWorkStage.Awake, "and leaves the other part as it was");
    const corrections = builder.world.resources.get(NetworkStats).mispredictionCount;
    expect(corrections <= CORRECTIONS_AT_MOST, `building at a round trip of 150 ms needed ${corrections} corrections`);
    const shapes = shapesIn(server.world);
    for (let tries = 0; tries < SAVE_TRIES; tries++) {
        await sleep(SAVE_TRY_MS);
        await step(server.world);
    }
    for (const {world} of players) world.stop();
    players.length = 0;
    server.world.stop();

    const later = await startServer(store);
    await until(later.world, NEVER, undefined, SETTLE_TICKS);
    expect(pipeWorkIn(later.world)?.stage === PipeWorkStage.Awake && shapesIn(later.world) === shapes && isOpenTile(later.world, STREAM), "after the server has started again the part is still awake, with its pipes and its bridge");
    expect(pipePlacesIn(later.world).every(({isLocked}) => isLocked), "and still locked");
    const items = later.world.resources.get(Items);
    expect(items.differences().length === 0 && items.copiedIds().length === 0, `every item adds up after the restart: ${JSON.stringify(items.differences())}`);
    later.world.stop();
    finishTest("mmo pipes integration test");
}

void main();
