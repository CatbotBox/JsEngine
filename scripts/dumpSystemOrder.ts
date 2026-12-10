import {writeFileSync} from "fs";
import {resolve} from "path";
import {App} from "../src/engine/core";
import {Input} from "../src/engine/input";
import {MemoryPlatform} from "../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../src/hosts/terminal";
import {demoFrameHashFiles, startDemoForFrameHashes} from "../tests/support/demoFrameHashLaunch";
import type {HashedBackend, HashedDemo} from "../tests/support/demoFrameHashLaunch";
import {DEMO_FRAME_HASH_SCRIPTS, pendingWorkSettled, ScriptedInput} from "../tests/support/demoFrameHashScripts";
import {DeterministicRuntime} from "../tests/support/deterministicRuntime";
import {discardingOutput} from "../tests/support/discardingOutput";
import {CaseDump} from "./systemOrderText";

const ROOT = resolve(__dirname, "..");
const OUT_FLAG = "--out";
const FRAME_MS = 1000 / 60;
const RANDOM_SEED = 20261116;
const BOOT_DUMP_POINT = "boot";

interface DumpCase {
    readonly demo: HashedDemo;
    readonly backend: HashedBackend;
}

const CASES: readonly DumpCase[] = [
    {demo: "swarm", backend: "cells"},
    {demo: "swarm", backend: "pixels"},
    {demo: "tanks", backend: "cells"},
    {demo: "tanks", backend: "pixels"},
    {demo: "2d", backend: "cells"},
    {demo: "2d", backend: "pixels"},
    {demo: "3d", backend: "cells"},
    {demo: "3d", backend: "pixels"},
    {demo: "widgets", backend: "cells"},
    {demo: "widgets", backend: "pixels"},
];

async function dumpCase(dumpCase: DumpCase, runtime: DeterministicRuntime): Promise<string> {
    runtime.install(RANDOM_SEED);
    const host = nodePlatform();
    const platform = new MemoryPlatform({fileSource: demoFrameHashFiles(dumpCase.demo, host.files), inflate: host.inflate});
    const world = new App({platform}).createDebugWorld();
    const {output, endTick} = discardingOutput(dumpCase.backend);
    const keys = new ScriptedInput(world.resources.getOrCreate(Input));
    const dump = new CaseDump(dumpCase);
    try {
        await startDemoForFrameHashes({demo: dumpCase.demo, output, world});
        dump.record(BOOT_DUMP_POINT, world.rootSystemGroup!);
        for (const phase of DEMO_FRAME_HASH_SCRIPTS[dumpCase.demo]) {
            phase.atStart?.(keys, world);
            for (let tick = 0; tick < phase.ticks; tick++) {
                phase.eachTick?.(tick, keys, world);
                world.step(FRAME_MS);
                platform.advance(FRAME_MS);
                runtime.advance(FRAME_MS);
                endTick();
                if (phase.yieldsToPendingWork) await pendingWorkSettled();
            }
            dump.record(phase.segment, world.rootSystemGroup!);
        }
    } finally {
        world.stop();
        runtime.restore();
    }
    return dump.text();
}

function outPath(): string | undefined {
    const index = process.argv.indexOf(OUT_FLAG);
    if (index < 0) return undefined;
    const path = process.argv[index + 1];
    if (path === undefined) throw new Error(`${OUT_FLAG} needs a path`);
    return resolve(path);
}

async function main(): Promise<void> {
    const out = outPath();
    process.chdir(ROOT);
    const runtime = new DeterministicRuntime();
    const dumps: string[] = [];
    for (const each of CASES) dumps.push(await dumpCase(each, runtime));
    const text = dumps.join("\n\n") + "\n";
    if (out === undefined) process.stdout.write(text);
    else writeFileSync(out, text);
}

void main();
