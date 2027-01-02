import {App, createSystems, EntityQuery, NetworkRoles} from "../../src/engine/core";
import type {DebugWorld, World} from "../../src/engine/core";
import {Input, Key} from "../../src/engine/input";
import {ITEM_COLLECTIONS, ItemContainer, Items, ItemStack} from "../../src/engine/items";
import {clientReceiveLimitsOf, GhostOwner, NETWORK_SYSTEMS, NetworkClient, networkLinkSettingsOf, NetworkServer, NetworkStats} from "../../src/engine/network";
import {SavedWorld} from "../../src/engine/savedWorlds";
import type {SchemaEntry} from "../../src/engine/scene";
import {MemoryNetwork, memoryNetworkUrl} from "../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {backendTypeNames} from "../../src/toolchain/generate/reachability";
import {JobsConfig} from "../../demo/mmo/generated/resources";
import {ItemId} from "../../demo/mmo/scripts/belongings/itemNames";
import {BotCare} from "../../demo/mmo/scripts/jobs/bots/gathererBot";
import {StrikeResult} from "../../demo/mmo/scripts/jobs/jobComponents";
import {jobNumberOf} from "../../demo/mmo/scripts/jobs/jobList";
import {Saying} from "../../demo/mmo/scripts/talk/talkComponents";
import {pendingWorkSettled, ScriptedInput} from "../support/demoFrameHashScripts";
import {startCellsDemo, MMO_PROJECT} from "../support/demoProjects";
import {expect, finishTest, NETWORK_WARNINGS, recordConsole} from "../support/integrationReport";
import {sleep} from "../support/waiting";
import {GATHERER, GATHERER_JOB, gatherAStep, workerOf} from "../support/mmoGatherer";
import {workSpotsOf} from "../support/mmoPlaces";
import {ScriptedWalk, wayBetween} from "../support/mmoWalk";
import type {Spot} from "../support/mmoWalk";

const NETWORK_SEED = 20270103;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const ROUND_TRIP_150_MS: MemoryNetworkConditions = {oneWayLatencyMs: 75, jitterMs: 10, lossFraction: 0, retransmitDelayMs: 0};
const TERMINAL_SIZE = {columns: 80, rows: 24};
const ANY_FREE_PORT = 0;
const SETTLE_TICKS = 2 * TICKS_PER_SECOND;
const MOST_WALK_TICKS = 40 * TICKS_PER_SECOND;
const SAVE_TRY_MS = 100;
const MOST_SAVE_TRIES = 50;
const WORK_TICKS = 45 * TICKS_PER_SECOND;
const PERFECT_SHARE_AT_LEAST = 0.85;
const CORRECTIONS_AT_MOST = 3;
const STOLEN_SCRAP = 9999;
const PHRASES_IN_A_ROW = 8;
const PHRASES_HEARD_AT_MOST = 4;
const HEAPS_OF_ONE_ROUND = 2;
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];

recordConsole({forbiddenWarnings: NETWORK_WARNINGS});

interface Player {
    readonly world: DebugWorld;
    readonly client: NetworkClient;
    readonly keys: ScriptedInput;
    readonly terminal: MemoryTerminal;
    readonly care: BotCare;
}

interface Tally {
    readonly strikes: number;
    readonly perfect: number;
}

const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: ROUND_TRIP_150_MS});
const players: Player[] = [];

function projectPlatform(): MemoryPlatform {
    const {files, inflate} = nodePlatform();
    return new MemoryPlatform({fileSource: files, inflate});
}

async function startServer(): Promise<{readonly world: World, readonly url: string}> {
    const world = new App({platform: projectPlatform()}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await MMO_PROJECT.startProject(world, {directory: MMO_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    const listener = world.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now, clientReceiveLimitsOf(world));
    return {world, url: memoryNetworkUrl(listener.port)};
}

async function startPlayer(url: string, care: BotCare): Promise<Player> {
    const world = new App({platform: projectPlatform()}).createDebugWorld(), terminal = new MemoryTerminal(TERMINAL_SIZE), client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    client.connect(url);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), MMO_PROJECT);
    const player = {world, client, keys: new ScriptedInput(world.resources.getOrCreate(Input)), terminal, care};
    players.push(player);
    return player;
}

async function run(server: World, ticks: number, eachTick: () => void = () => undefined): Promise<void> {
    for (let tick = 0; tick < ticks; tick++) {
        eachTick();
        network.advance(TICK_MS);
        for (const world of [server, ...players.map(({world: each}) => each)]) world.step(TICK_MS);
        for (const {terminal} of players) terminal.clear();
        await pendingWorkSettled();
    }
}

function timesSaid(world: World, speaker: number): number {
    const query = new EntityQuery(world, [Saying, GhostOwner]);
    let times = 0;
    query.stream({read: {saying: Saying, owner: GhostOwner}}).forEach(({saying, owner}) => {
        if (owner.connectionId === speaker) times = saying.times;
    });
    query.dispose();
    return times;
}

async function main(): Promise<void> {
    const server = await startServer(), calm = await startPlayer(server.url, BotCare.HoldsTheButton), eager = await startPlayer(server.url, BotCare.HitsTheGlint);
    await run(server.world, SETTLE_TICKS);
    const {rack, townHeaps} = workSpotsOf(server.world), ways: readonly ((player: Player) => Spot)[] = [() => rack, () => townHeaps];
    for (const goalOf of ways) {
        for (const player of players) {
            const here = (): Spot => workerOf(player.world, player.client.connectionId)!, walk = new ScriptedWalk(wayBetween(server.world, here(), goalOf(player)));
            let isThere = false;
            for (let tick = 0; tick < MOST_WALK_TICKS && !isThere; tick++) await run(server.world, 1, () => {
                isThere = walk.step(here(), player.keys);
            });
        }
        if (goalOf(calm) === rack) await run(server.world, SETTLE_TICKS, () => players.forEach(({world, keys, care, client}) => workerOf(world, client.connectionId)?.job === GATHERER_JOB ? keys.hold([]) : gatherAStep(world, keys, care)));
    }
    const lastStrike = new Map<number, number>(), tallies = new Map<number, Tally>();
    const countStrikes = (): void => {
        for (const {client: {connectionId}} of players) {
            const strike = workerOf(server.world, connectionId)?.strike;
            if (strike === undefined || strike.tick === (lastStrike.get(connectionId) ?? 0)) continue;
            lastStrike.set(connectionId, strike.tick);
            const {strikes, perfect} = tallies.get(connectionId) ?? {strikes: 0, perfect: 0};
            tallies.set(connectionId, {strikes: strikes + 1, perfect: perfect + (strike.result === StrikeResult.Perfect ? 1 : 0)});
        }
    };
    await run(server.world, WORK_TICKS, () => {
        for (const {world, keys, care} of players) gatherAStep(world, keys, care);
        countStrikes();
    });
    for (const {keys} of players) keys.hold([]);
    await run(server.world, SETTLE_TICKS, countStrikes);

    const {gathering, jobs} = server.world.resources.get(JobsConfig), job = jobNumberOf(server.world.resources.get(JobsConfig), GATHERER), {bestBonus} = jobs[job - 1];
    const calmId = calm.client.connectionId, eagerId = eager.client.connectionId, calmTally = tallies.get(calmId)!, eagerTally = tallies.get(eagerId)!;
    const calmWorker = workerOf(server.world, calmId)!, eagerWorker = workerOf(server.world, eagerId)!;
    expect([server.world, calm.world, eager.world].every(world => workerOf(world, calmId)?.job === job && workerOf(world, eagerId)?.job === job), "both took the pick from the rack, and everybody sees that they are Gatherers");
    expect(calmTally.strikes > HEAPS_OF_ONE_ROUND * gathering.strikesEachHeap && calmTally.perfect === 0, `holding the button struck ${calmTally.strikes} times, from one heap to the next, without a bonus`);
    expect(calmWorker.gathered.scrap === calmTally.strikes * gathering.scrapEachStrike, `it gave ${calmWorker.gathered.scrap} scrap and ${calmWorker.gathered.pipePieces} pipe pieces`);
    expect(eagerTally.perfect / eagerTally.strikes >= PERFECT_SHARE_AT_LEAST, `with a round trip of 150 ms the server found ${eagerTally.perfect} of ${eagerTally.strikes} strikes at the glint perfect`);
    expect(eagerWorker.gathered.scrap === eagerTally.strikes * gathering.scrapEachStrike + eagerTally.perfect * gathering.scrapEachStrike * bestBonus, `each of them gave a quarter more: ${eagerWorker.gathered.scrap} scrap and ${eagerWorker.gathered.pipePieces} pipe pieces`);
    for (const {world, client: {connectionId}} of players) {
        const own = workerOf(world, connectionId)!, there = workerOf(server.world, connectionId)!, {mispredictionCount} = world.resources.get(NetworkStats);
        expect(JSON.stringify(own.gathered) === JSON.stringify(there.gathered) && own.x === there.x && own.y === there.y, "a player's own screen and the server agree on the loot and the place");
        expect(mispredictionCount <= CORRECTIONS_AT_MOST, `working needed ${mispredictionCount} corrections in ${WORK_TICKS / TICKS_PER_SECOND} seconds`);
    }

    const isKept = (): boolean => {
        const kept = server.world.resources.get(SavedWorld).entries(ITEM_COLLECTIONS[0]).map(([, stacks]) => stacks), sumOf = (stacks: (typeof kept)[number], item: ItemId): number => stacks.reduce((sum, {kind, count}) => kind === item ? sum + count : sum, 0);
        return [calmWorker, eagerWorker].every(({gathered}) => kept.some(stacks => sumOf(stacks, ItemId.Scrap) === gathered.scrap && sumOf(stacks, ItemId.PipePiece) === gathered.pipePieces));
    };
    for (let tries = 0; tries < MOST_SAVE_TRIES && !isKept(); tries++) {
        await sleep(SAVE_TRY_MS);
        await run(server.world, 1);
    }
    expect(isKept(), "what was gathered is kept for the next visit");

    const cheats = new EntityQuery(eager.world, [ItemContainer]);
    cheats.stream({write: {bag: ItemContainer}}).forEach(({bag}) => {
        bag.places = [Object.assign(new ItemStack(), {kind: ItemId.Scrap, count: STOLEN_SCRAP})];
    });
    cheats.dispose();
    await run(server.world, SETTLE_TICKS);
    expect(workerOf(server.world, eagerId)!.gathered.scrap === eagerWorker.gathered.scrap, "scrap a page gives itself never reaches the server");

    calm.keys.tap(Key.Num1);
    await run(server.world, SETTLE_TICKS);
    expect(timesSaid(eager.world, calmId) === 1, "a phrase is heard by the other player");
    for (let count = 0; count < PHRASES_IN_A_ROW; count++) {
        calm.keys.tap(Key.Num2);
        await run(server.world, 1);
        await run(server.world, 1);
    }
    await run(server.world, SETTLE_TICKS);
    expect(timesSaid(eager.world, calmId) <= PHRASES_HEARD_AT_MOST, `of ${PHRASES_IN_A_ROW} more phrases in a row only ${timesSaid(eager.world, calmId) - 1} were heard`);
    const items = server.world.resources.get(Items);
    expect(items.differences().length === 0 && items.copiedIds().length === 0 && items.changedFromOutside().length === 0, `every item adds up: ${JSON.stringify(items.differences())}`);
    for (const {world} of players) world.stop();
    server.world.stop();
    finishTest("mmo jobs integration test");
}

void main();
