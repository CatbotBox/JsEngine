import {writeFileSync} from "fs";
import {resolve} from "path";
import {App, SystemGroup} from "../src/engine/core";
import type {System} from "../src/engine/core";
import {Input} from "../src/engine/input";
import {MemoryPlatform, MemoryTerminal} from "../src/engine/testing/memoryPlatform";
import type {PixelPresenter, PixelPresenterSize} from "../src/backends/pixels";
import {AnsiCellPresenter, nodePlatform} from "../src/hosts/terminal";
import {demoFrameHashFiles, startDemoForFrameHashes} from "../tests/support/demoFrameHashLaunch";
import type {HashedBackend, HashedDemo, HashedOutput} from "../tests/support/demoFrameHashLaunch";
import {DEMO_FRAME_HASH_SCRIPTS, pendingWorkSettled, ScriptedInput} from "../tests/support/demoFrameHashScripts";
import {DeterministicRuntime} from "../tests/support/deterministicRuntime";

const ROOT = resolve(__dirname, "..");
const OUT_FLAG = "--out";
const FRAME_MS = 1000 / 60;
const RANDOM_SEED = 20261116;
const CELL_SIZE = {columns: 120, rows: 40};
const PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const INDENT = "  ";
const ROOT_DEPTH = 0;
const BOOT_DUMP_POINT = "boot";

interface DumpCase {
    readonly demo: HashedDemo;
    readonly backend: HashedBackend;
}

const CASES: readonly DumpCase[] = [
    {demo: "swarm", backend: "cells"},
    {demo: "swarm", backend: "pixels"},
    {demo: "2d", backend: "cells"},
    {demo: "2d", backend: "pixels"},
    {demo: "3d", backend: "cells"},
    {demo: "3d", backend: "pixels"},
    {demo: "widgets", backend: "cells"},
    {demo: "widgets", backend: "pixels"},
];

class DiscardingPixelPresenter implements PixelPresenter {
    public constructor(private readonly pixelSize: PixelPresenterSize) {
    }

    public size(): PixelPresenterSize {
        return this.pixelSize;
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(): void {
    }
}

interface DiscardingOutput {
    readonly output: HashedOutput;
    readonly endTick: () => void;
}

function discardingOutput(backend: HashedBackend): DiscardingOutput {
    if (backend === "cells") {
        const terminal = new MemoryTerminal(CELL_SIZE);
        return {output: {backend, presenter: new AnsiCellPresenter(terminal)}, endTick: () => terminal.clear()};
    }
    return {output: {backend, presenter: new DiscardingPixelPresenter(PIXEL_SIZE)}, endTick: () => undefined};
}

function systemOrderLines(group: SystemGroup, depth: number, lines: string[]): string[] {
    for (const system of group.systems) {
        lines.push(systemLine(system, depth));
        if (system instanceof SystemGroup) systemOrderLines(system, depth + 1, lines);
    }
    return lines;
}

function systemLine(system: System, depth: number): string {
    const disabledMarker = system.enabled ? "" : " [disabled]";
    return `${INDENT.repeat(depth)}${system.constructor.name}${disabledMarker}`;
}

class CaseDump {
    private readonly lines: string[] = [];
    private previous: string | undefined;

    public constructor(dumpCase: DumpCase) {
        this.lines.push(`== ${dumpCase.demo} ${dumpCase.backend}`);
    }

    public record(point: string, root: SystemGroup): void {
        const order = systemOrderLines(root, ROOT_DEPTH, []).join("\n");
        if (order === this.previous) {
            this.lines.push(`unchanged after ${point}`);
            return;
        }
        this.previous = order;
        this.lines.push(`-- after ${point}`, order);
    }

    public text(): string {
        return this.lines.join("\n");
    }
}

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
                phase.eachTick?.(tick, keys);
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
