import {join, resolve} from "path";
import {App} from "../../src/engine/core";
import type {DebugWorld, World} from "../../src/engine/core";
import {QueryAccessRecorder} from "../../src/engine/core/systemIntrospection";
import {unorderedSystems} from "../../src/engine/core/unorderedSystems";
import type {UnorderedSystems} from "../../src/engine/core/unorderedSystems";
import {Input, Key} from "../../src/engine/input";
import {NetworkClient, NetworkClientState} from "../../src/engine/network";
import {pressKey, releaseKey} from "../../src/engine/testing/keyPresses";
import {MemoryNetwork} from "../../src/engine/testing/memoryNetwork";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../src/hosts/terminal";
import {playedUnorderedSystems} from "../../src/toolchain/projectData/headlessSystemOrder";
import {demoFrameHashFiles, startDemoForFrameHashes} from "../support/demoFrameHashLaunch";
import type {HashedBackend, HashedDemo} from "../support/demoFrameHashLaunch";
import {DEMO_FRAME_HASH_SCRIPTS, pendingWorkSettled, ScriptedInput} from "../support/demoFrameHashScripts";
import {DeterministicRuntime} from "../support/deterministicRuntime";
import {discardingOutput} from "../support/discardingOutput";
import {useOpenEditorProject} from "../support/editorAppUse";
import {expect, finishTest, recordConsole} from "../support/integrationReport";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "../support/demoProjects";
import {seededSwarmPlatform, startSwarmServerWorld} from "../support/swarm/coopWorlds";
import {countOf, destroyEnemies} from "../support/swarm/entities";
import {markSwarmTipsSeen} from "../support/swarm/progress";
import {INCLUDING_BOSSES} from "../support/swarm/testConstants";
import {Boss} from "../../demo/swarm/scripts/bosses/bossComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../demo/swarm/generated/config";
import {leaveRunForTitle} from "../../demo/swarm/scripts/ui/coop/leaveRun";

const DEMOS: readonly HashedDemo[] = ["swarm", "tanks", "2d", "3d", "widgets", "marble"];
const BACKENDS: readonly HashedBackend[] = ["cells", "pixels"];
const EDITOR_APP = join(resolve(__dirname, "..", ".."), "src", "editor", "app");
const FRAME_MS = 1000 / 60;
const RANDOM_SEED = 20261116;
const NETWORK_SEED = 20261223;
const JOIN_TICKS = 180;
const BOSS_WAVE_TICKS = 420;
const LEAVE_TICKS = 60;
const SOLO_TICKS = 420;
const TICKS_BETWEEN_COLLECTIONS = 30;
const SAFE_LIVES = 99;
const FIRE_AND_MOVE_KEYS: readonly Key[] = [Key.Right, Key.Up, Key.A];
const KNOWN_PAIRS: ReadonlySet<string> = new Set([
    "PredictionCorrectionDrawSystem before RenderMeshBoundsSystem",
    "PredictionCorrectionDrawSystem before SceneLightsGatherSystem",
    "DasherLookSystem before EnemyLookSystem",
]);
const PAIRS_OF_SEPARATELY_IMPORTED_UI_FEATURES: ReadonlySet<string> = new Set([
    "UiDockBuildSystem before UiFoldoutLookSystem",
    "UiModalLookSystem before UiDockBuildSystem",
    "UiTreeRowSystem before UiPickerRowSystem",
]);

recordConsole();

function pairName({first, second}: UnorderedSystems): string {
    return `${first.constructor.name} before ${second.constructor.name}`;
}

async function unorderedPairsPlaying(demo: HashedDemo, backend: HashedBackend): Promise<ReadonlySet<string>> {
    const runtime = new DeterministicRuntime(), host = nodePlatform(), pairs = new Set<string>();
    runtime.install(RANDOM_SEED);
    const platform = new MemoryPlatform({fileSource: demoFrameHashFiles(demo, host.files), inflate: host.inflate});
    const world = new App({platform}).createDebugWorld(), {output, endTick} = discardingOutput(backend);
    const keys = new ScriptedInput(world.resources.getOrCreate(Input)), recorder = new QueryAccessRecorder(world);
    recorder.attach();
    try {
        await startDemoForFrameHashes({demo, output, world});
        for (const phase of DEMO_FRAME_HASH_SCRIPTS[demo]) {
            phase.atStart?.(keys, world);
            for (let tick = 0; tick < phase.ticks; tick++) {
                phase.eachTick?.(tick, keys, world);
                world.step(FRAME_MS);
                platform.advance(FRAME_MS);
                runtime.advance(FRAME_MS);
                endTick();
                if (phase.yieldsToPendingWork) await pendingWorkSettled();
            }
            for (const pair of unorderedSystems(world, recorder)) pairs.add(pairName(pair));
        }
    } finally {
        recorder.detach();
        world.stop();
        runtime.restore();
    }
    return pairs;
}

class RecordedWorld {
    private readonly recorder: QueryAccessRecorder;
    private readonly pairs = new Set<string>();

    public constructor(public readonly name: string, public readonly world: World) {
        this.recorder = new QueryAccessRecorder(world);
    }

    public step(): void {
        this.recorder.attach();
        try {
            this.world.step(FRAME_MS);
        } finally {
            this.recorder.detach();
        }
    }

    public collectPairs(): void {
        for (const pair of unorderedSystems(this.world, this.recorder)) this.pairs.add(pairName(pair));
    }

    public expectStatedOrders(place: string): void {
        expectNoPairs(`${this.name} ${place}`, this.pairs);
        this.pairs.clear();
    }
}

class RecordedMatch {
    public constructor(private readonly network: MemoryNetwork, public readonly worlds: readonly RecordedWorld[]) {
    }

    public async play(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.network.advance(FRAME_MS);
            for (const world of this.worlds) world.step();
            await pendingWorkSettled();
            if (tick % TICKS_BETWEEN_COLLECTIONS === 0) for (const world of this.worlds) world.collectPairs();
        }
    }
}

function expectNoPairs(where: string, pairs: ReadonlySet<string>): void {
    const unstated = [...pairs].filter(pair => !KNOWN_PAIRS.has(pair));
    expect(unstated.length === 0, `${where}: systems that share component data have a stated order${unstated.map(pair => `\n     ${pair}`).join("")}`);
}

async function startSwarmPlayer(network: MemoryNetwork, backend: HashedBackend): Promise<{world: DebugWorld, client: NetworkClient}> {
    const world = new App({platform: seededSwarmPlatform()}).createDebugWorld(), {output} = discardingOutput(backend);
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    if (output.backend === "cells") await startCellsDemo(world, output.presenter, SWARM_PROJECT);
    else await startPixelsDemo(world, output.presenter, SWARM_PROJECT);
    markSwarmTipsSeen(world);
    return {world, client};
}

function startWave(server: World, wave: number): void {
    const state = server.resources.get(SwarmState);
    destroyEnemies(server, INCLUDING_BOSSES);
    state.augmentPicks = [];
    state.lives = SAFE_LIVES;
    state.wave = wave;
    state.intermissionRemainingMs = FRAME_MS;
}

async function checkSwarmCoop(backend: HashedBackend): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED}), {world: server, url} = await startSwarmServerWorld(network);
    const host = await startSwarmPlayer(network, backend), guest = await startSwarmPlayer(network, backend);
    const hosting = new RecordedWorld("the host's server", server), players = [new RecordedWorld("the host", host.world), new RecordedWorld("the guest", guest.world)];
    const match = new RecordedMatch(network, [hosting, ...players]), place = `in Swarm co-op on ${backend}`;
    host.client.connect(url);
    await match.play(JOIN_TICKS);
    guest.client.connect(url);
    await match.play(JOIN_TICKS);
    expect([host, guest].every(({client}) => client.state === NetworkClientState.Connected), `both players are ${place}`);
    for (const {world} of [host, guest]) for (const key of FIRE_AND_MOVE_KEYS) pressKey(world, key);
    const {everyWaves, order} = server.resources.get(SwarmConfig).bosses;
    for (let boss = 1; boss <= order.length; boss++) {
        startWave(server, boss * everyWaves);
        await match.play(BOSS_WAVE_TICKS);
        expect(countOf(guest.world, Boss) > 0, `the guest sees the boss of wave ${boss * everyWaves}`);
    }
    for (const world of match.worlds) world.expectStatedOrders(place);
    for (const key of FIRE_AND_MOVE_KEYS) releaseKey(guest.world, key);
    leaveRunForTitle(guest.world, guest.world.resources.get(SwarmState));
    await match.play(LEAVE_TICKS);
    pressKey(guest.world, Key.Enter);
    await match.play(SOLO_TICKS);
    expect(guest.world.resources.get(SwarmState).phase === SwarmPhase.Playing, `the guest plays alone after leaving, on ${backend}`);
    players[1].expectStatedOrders(`alone after leaving Swarm co-op, on ${backend}`);
    for (const {world} of match.worlds) world.stop();
}

async function main(): Promise<void> {
    for (const backend of BACKENDS) {
        for (const demo of DEMOS) expectNoPairs(`${demo} on ${backend}`, await unorderedPairsPlaying(demo, backend));
        await checkSwarmCoop(backend);
    }
    for (const backend of BACKENDS) {
        const {unordered} = await playedUnorderedSystems(EDITOR_APP, backend, "regenerate", useOpenEditorProject);
        const unstated = unordered.map(({first, second}) => `${first} before ${second}`).filter(pair => !PAIRS_OF_SEPARATELY_IMPORTED_UI_FEATURES.has(pair));
        expect(unstated.length === 0, `the editor app with an open project on ${backend}: systems that share component data have a stated order, unless a game can import one without the other${unstated.map(pair => `\n     ${pair}`).join("")}`);
    }
    finishTest("system order");
}

void main();
