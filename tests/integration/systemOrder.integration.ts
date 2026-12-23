import {join, resolve} from "path";
import {App} from "../../src/engine/core";
import {QueryAccessRecorder} from "../../src/engine/core/systemIntrospection";
import {unorderedSystems} from "../../src/engine/core/unorderedSystems";
import type {UnorderedSystems} from "../../src/engine/core/unorderedSystems";
import {Input} from "../../src/engine/input";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../src/hosts/terminal";
import {playedUnorderedSystems} from "../../src/toolchain/projectData/headlessSystemOrder";
import {demoFrameHashFiles, startDemoForFrameHashes} from "../support/demoFrameHashLaunch";
import type {HashedBackend, HashedDemo} from "../support/demoFrameHashLaunch";
import {DEMO_FRAME_HASH_SCRIPTS, pendingWorkSettled, ScriptedInput} from "../support/demoFrameHashScripts";
import {DeterministicRuntime} from "../support/deterministicRuntime";
import {discardingOutput} from "../support/discardingOutput";
import {expect, finishTest, recordConsole} from "../support/integrationReport";

const DEMOS: readonly HashedDemo[] = ["swarm", "tanks", "2d", "3d", "widgets", "marble"];
const BACKENDS: readonly HashedBackend[] = ["cells", "pixels"];
const EDITOR_APP = join(resolve(__dirname, "..", ".."), "src", "editor", "app");
const FRAME_MS = 1000 / 60;
const RANDOM_SEED = 20261116;
const ORDER_DIFFERS_IN_COOP: ReadonlySet<string> = new Set([
    "TitleAttractSystem before TurningArtSystem",
    "AimMarkerSystem before TurningArtSystem",
    "SwarmMotionSystem before TurningArtSystem",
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

async function main(): Promise<void> {
    for (const demo of DEMOS) {
        for (const backend of BACKENDS) {
            const unstated = [...await unorderedPairsPlaying(demo, backend)].filter(pair => !ORDER_DIFFERS_IN_COOP.has(pair));
            expect(unstated.length === 0, `${demo} on ${backend}: systems that share component data have a stated order${unstated.map(pair => `\n     ${pair}`).join("")}`);
        }
    }
    for (const backend of BACKENDS) {
        const {unordered} = await playedUnorderedSystems(EDITOR_APP, backend, "regenerate");
        expect(unordered.length === 0, `the editor app on ${backend}: systems that share component data have a stated order${unordered.map(({first, second}) => `\n     ${first} before ${second}`).join("")}`);
    }
    finishTest("system order");
}

void main();
