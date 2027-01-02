import {App, createSystems, EntityQuery, NetworkRoles} from "../../src/engine/core";
import type {DebugWorld, World} from "../../src/engine/core";
import {Input, Key} from "../../src/engine/input";
import {installWorldJoining} from "../../src/engine/lastingWorlds";
import {clientReceiveLimitsOf, GhostOwner, NETWORK_SYSTEMS, NetworkClient, NetworkClientState, networkLinkSettingsOf, NetworkServer, NetworkStats} from "../../src/engine/network";
import type {SchemaEntry} from "../../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {TileMap} from "../../src/engine/tileMaps";
import {refusedTilesIn} from "../../src/engine/tileMaps/online";
import {LocalPosition} from "../../src/engine/translation";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {backendTypeNames} from "../../src/toolchain/generate/reachability";
import {UnderworksConfig} from "../../demo/underworks/generated/resources";
import {ArrivalArea} from "../../demo/underworks/scripts/cave/caveComponents";
import {Digger} from "../../demo/underworks/scripts/diggers/diggerComponents";
import {nameTextOf} from "../../demo/underworks/scripts/diggers/diggerNames";
import {JoiningNote} from "../../demo/underworks/scripts/joining/joiningComponents";
import {startCellsDemo, UNDERWORKS_PROJECT} from "../support/demoProjects";
import {pendingWorkSettled, ScriptedInput} from "../support/demoFrameHashScripts";
import {expect, finishTest, NETWORK_WARNINGS, recordConsole} from "../support/integrationReport";

const NETWORK_SEED = 20270102;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const TERMINAL_SIZE = {columns: 80, rows: 24};
const ANY_FREE_PORT = 0;
const SETTLE_TICKS = 2 * TICKS_PER_SECOND;
const WALK_TICKS = 3 * TICKS_PER_SECOND;
const RETRY_TICKS = 6 * TICKS_PER_SECOND;
const PLAYERS = 3;
const SEEN_WITHIN_UNITS = 1 / 32;
const FAR_AWAY_UNITS = 400;
const WALKED_AT_LEAST_UNITS = 10;
const TILE_UNITS = 4;
const HALF = 0.5;
const SOFT_ROCK = "softRock";
const DUG_FLOOR = "pebbleFloor";
const BLOCK_TILES = 3;
const NEXT_TILES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const OPEN_TILES_AT_LEAST = 20_000;
const CLOSED_TILES_AT_MOST = 700;
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];

recordConsole({forbiddenWarnings: NETWORK_WARNINGS});

interface DiggerView {
    readonly owner: number;
    readonly name: string;
    readonly x: number;
    readonly y: number;
}

interface Player {
    readonly world: DebugWorld;
    readonly client: NetworkClient;
    readonly keys: ScriptedInput;
    readonly terminal: MemoryTerminal;
}

const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
const worlds: World[] = [];
const players: Player[] = [];

function projectPlatform(): MemoryPlatform {
    const {files, inflate} = nodePlatform();
    return new MemoryPlatform({fileSource: files, inflate});
}

function diggersIn(world: World): DiggerView[] {
    const diggers: DiggerView[] = [], config = world.resources.get(UnderworksConfig), query = new EntityQuery(world, [Digger, GhostOwner, LocalPosition]);
    query.stream({read: {digger: Digger, owner: GhostOwner, position: LocalPosition}}).forEach(({digger, owner, position}) => diggers.push({owner: owner.connectionId, name: nameTextOf(config, digger), x: position.x, y: position.y}));
    query.dispose();
    return diggers.sort((a, b) => a.owner - b.owner);
}

function diggerOf(world: World, owner: number): DiggerView | undefined {
    return diggersIn(world).find(digger => digger.owner === owner);
}

async function run(ticks: number): Promise<void> {
    for (let tick = 0; tick < ticks; tick++) {
        network.advance(TICK_MS);
        for (const world of worlds) world.step(TICK_MS);
        for (const {terminal} of players) terminal.clear();
        await pendingWorkSettled();
    }
}

async function startServer(): Promise<{readonly world: World, readonly server: NetworkServer, readonly url: string}> {
    const world = new App({platform: projectPlatform()}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await UNDERWORKS_PROJECT.startProject(world, {directory: UNDERWORKS_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    const server = world.resources.getOrCreate(NetworkServer), listener = server.listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now, clientReceiveLimitsOf(world));
    worlds.push(world);
    return {world, server, url: memoryNetworkUrl(listener.port)};
}

async function startPlayer(urlOrNoneForAlone: string | undefined): Promise<Player> {
    const world = new App({platform: projectPlatform()}).createDebugWorld(), terminal = new MemoryTerminal(TERMINAL_SIZE);
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    if (urlOrNoneForAlone !== undefined) client.connect(urlOrNoneForAlone);
    installWorldJoining(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), UNDERWORKS_PROJECT);
    const player = {world, client, keys: new ScriptedInput(world.resources.getOrCreate(Input)), terminal};
    worlds.push(world);
    players.push(player);
    return player;
}

function checkCave(world: World): void {
    const maps = new EntityQuery(world, [TileMap]), arrivals = new EntityQuery(world, [ArrivalArea, LocalPosition]);
    const map = maps.tryGetSingleton({map: TileMap})!.map as TileMap, {x, y} = arrivals.tryGetSingleton({position: LocalPosition})!.position, {columns, rows} = map.extent;
    const isOpen = (column: number, row: number): boolean => map.tileIn(column, row)?.solid === false, open: string[] = [], keyOf = (column: number, row: number): string => `${column},${row}`;
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) if (isOpen(column, row)) open.push(keyOf(column, row));
    const isOpenBlock = (left: number, top: number): boolean => Array.from({length: BLOCK_TILES * BLOCK_TILES}, (_, index) => isOpen(left + index % BLOCK_TILES, top + Math.floor(index / BLOCK_TILES))).every(Boolean);
    const hasRoom = open.every(key => {
        const [column, row] = key.split(",").map(Number);
        return Array.from({length: BLOCK_TILES * BLOCK_TILES}, (_, index) => isOpenBlock(column - index % BLOCK_TILES, row - Math.floor(index / BLOCK_TILES))).some(Boolean);
    });
    const reached = new Set<string>(), waiting: (readonly [number, number])[] = [[Math.floor(x / TILE_UNITS), Math.floor(y / TILE_UNITS)]];
    for (let spot = waiting.pop(); spot !== undefined; spot = waiting.pop()) {
        const [column, row] = spot;
        if (reached.has(keyOf(column, row)) || !isOpen(column, row)) continue;
        reached.add(keyOf(column, row));
        for (const [right, down] of NEXT_TILES) waiting.push([column + right, row + down]);
    }
    maps.dispose();
    arrivals.dispose();
    expect(columns === 400 && rows === 400 && open.length > OPEN_TILES_AT_LEAST, `the cave has 400 x 400 tiles, ${open.length} of them open`);
    expect(hasRoom, "every open tile lies in an open block of three by three, so nobody gets stuck in a gap");
    expect(open.length - reached.size > 0 && open.length - reached.size <= CLOSED_TILES_AT_MOST, `all but the ${open.length - reached.size} tiles behind the gate can be reached on foot`);
}

function caveIn(world: World): TileMap {
    const maps = new EntityQuery(world, [TileMap]), map = maps.tryGetSingleton({map: TileMap})!.map as TileMap;
    maps.dispose();
    return map;
}

function placeDigger(world: World, owner: number, xUnits: number, yUnits: number): void {
    const query = new EntityQuery(world, [Digger, GhostOwner, LocalPosition]);
    query.stream({read: {owner: GhostOwner}, write: {position: LocalPosition}}).forEach(({owner: {connectionId}, position}) => {
        if (connectionId !== owner) return;
        position.x = xUnits;
        position.y = yUnits;
    });
    query.dispose();
}

function softRocksRightOfOpenGround(map: TileMap): (readonly [column: number, row: number])[] {
    const {columns, rows} = map.extent, isOpen = (column: number, row: number): boolean => map.tileIn(column, row)?.solid === false, found: (readonly [number, number])[] = [];
    for (let row = BLOCK_TILES; row < rows - BLOCK_TILES; row++) for (let column = BLOCK_TILES; column < columns - BLOCK_TILES; column++) {
        if (map.tileIn(column, row)?.name === SOFT_ROCK && isOpen(column - 1, row) && isOpen(column - 2, row) && isOpen(column - 1, row - 1) && isOpen(column - 1, row + 1)) found.push([column, row]);
    }
    return found;
}

async function checkDigging(server: World, digger: Player, watcher: Player): Promise<void> {
    const truth = caveIn(server), own = caveIn(digger.world), seen = caveIn(watcher.world), [first, second] = softRocksRightOfOpenGround(truth), {connectionId} = digger.client;
    const standBeside = async ([column, row]: readonly [number, number]): Promise<void> => {
        for (const {client} of [digger, watcher]) placeDigger(server, client.connectionId, (column - HALF) * TILE_UNITS, (row + HALF) * TILE_UNITS);
        await run(SETTLE_TICKS);
        digger.keys.hold([Key.D]);
        await run(TICKS_PER_SECOND);
        digger.keys.hold([]);
        await run(SETTLE_TICKS);
    };
    const nameIn = (map: TileMap, [column, row]: readonly [number, number]): string | undefined => map.tileIn(column, row)?.name;
    await standBeside(first);
    const missesBefore = digger.world.resources.get(NetworkStats).mispredictionCount;
    expect(own.pieceCount > 0 && own.pieceCount < truth.pieceCount / 4, `a client has ${own.pieceCount} of the cave's ${truth.pieceCount} pieces`);
    digger.keys.hold([Key.Space]);
    await run(2);
    expect(nameIn(own, first) === DUG_FLOOR && nameIn(truth, first) === SOFT_ROCK, "a rock is gone at once for the player who digs, before the server knows");
    digger.keys.hold([]);
    await run(SETTLE_TICKS);
    expect([truth, own, seen].every(map => nameIn(map, first) === DUG_FLOOR), "then it is gone on the server and for the others");
    expect(digger.world.resources.get(NetworkStats).mispredictionCount === missesBefore, "digging needed no correction");

    await standBeside(second);
    server.resources.get(UnderworksConfig).clearing.reachUnits = 0;
    let refusedTiles = 0, wasShown = false;
    digger.keys.hold([Key.Space]);
    await run(2);
    digger.keys.hold([]);
    wasShown = nameIn(own, second) === DUG_FLOOR;
    for (let tick = 0; tick < SETTLE_TICKS; tick++) {
        await run(1);
        refusedTiles += refusedTilesIn(digger.world).length;
    }
    expect(wasShown && nameIn(own, second) === SOFT_ROCK && nameIn(truth, second) === SOFT_ROCK && refusedTiles === 1, `a rock the server won't let go comes back, and the game is told once (${refusedTiles})`);
    expect(diggerOf(digger.world, connectionId)!.x === diggerOf(server, connectionId)!.x, "the digger still stands where the server has it");
}

function noteIn(world: World): boolean {
    const query = new EntityQuery(world, [JoiningNote]), isShown = query.enabledEntityCount() > 0;
    query.dispose();
    return isShown;
}

async function main(): Promise<void> {
    const server = await startServer();
    await run(SETTLE_TICKS);
    checkCave(server.world);
    for (let count = 0; count < PLAYERS; count++) await startPlayer(server.url);
    await run(SETTLE_TICKS);
    const [first, second, third] = players, views = diggersIn(server.world);
    expect(views.length === PLAYERS && new Set(views.map(({name}) => name)).size === PLAYERS, `each player gets a digger with a name of its own: ${views.map(({name}) => name).join(", ")}`);
    expect(players.every(({world}) => diggersIn(world).map(({name}) => name).join() === views.map(({name}) => name).join()), "every player sees everybody, with the same names");
    expect(players.every(({world}) => !noteIn(world)), "the joining note is gone once a player has joined");

    const walker = first.client.connectionId;
    let walked = 0;
    for (const keys of [[Key.D], [Key.D, Key.S], [Key.A, Key.S], [Key.W]]) {
        const before = diggerOf(server.world, walker)!;
        first.keys.hold(keys);
        await run(WALK_TICKS);
        const {x, y} = diggerOf(server.world, walker)!;
        walked += Math.hypot(x - before.x, y - before.y);
    }
    first.keys.hold([]);
    await run(SETTLE_TICKS);
    const after = diggerOf(server.world, walker)!, own = diggerOf(first.world, walker)!, seen = diggerOf(second.world, walker)!;
    expect(walked > WALKED_AT_LEAST_UNITS, `the first player walked ${walked.toFixed(1)} units`);
    expect(own.x === after.x && own.y === after.y, "its own screen and the server agree on the very spot");
    expect(Math.hypot(seen.x - after.x, seen.y - after.y) <= SEEN_WITHIN_UNITS, "another player sees it there");
    expect(first.world.resources.get(NetworkStats).mispredictionCount === 0, `walking along walls needed no correction (${first.world.resources.get(NetworkStats).mispredictionCount})`);

    await checkDigging(server.world, first, second);

    const {x, y} = diggerOf(server.world, third.client.connectionId)!;
    placeDigger(server.world, third.client.connectionId, x + FAR_AWAY_UNITS, y);
    await run(SETTLE_TICKS);
    expect(diggersIn(first.world).length === PLAYERS - 1 && diggersIn(third.world).length === 1, "a player far away is neither seen nor sees the others");

    const leaver = second.client.connectionId;
    second.client.disconnect();
    await run(SETTLE_TICKS);
    expect(diggersIn(server.world).length === PLAYERS - 1 && diggerOf(first.world, leaver) === undefined, "a player who leaves disappears");

    server.server.close();
    await run(SETTLE_TICKS);
    const isAlone = (): boolean => diggersIn(first.world).every(({owner}) => owner === walker);
    expect(first.client.state !== NetworkClientState.Connected && isAlone() && noteIn(first.world), "without the server the screen stands still and the note says so");
    await run(RETRY_TICKS);
    expect(first.client.state !== NetworkClientState.Connected && isAlone(), "trying again makes no other digger");

    const alone = await startPlayer(undefined);
    await run(SETTLE_TICKS);
    expect(diggersIn(alone.world).length === 1 && !noteIn(alone.world), "without a server one digger walks alone");
    const mapless = await startPlayer(undefined);
    await run(SETTLE_TICKS);
    caveIn(mapless.world).areas = [];
    await run(SETTLE_TICKS);
    expect(noteIn(mapless.world), "a page without a server and without a map shows a note instead");
    for (const world of worlds) world.stop();
    finishTest("underworks integration test");
}

void main();
