import type {System, World} from "../src/engine/core";
import type {SystemCtor} from "../src/engine/core/system";
import {Input} from "../src/engine/input";
import {UiDrawListSystem, UiLayoutSystem} from "../src/engine/ui";
import {EditorAppProject} from "../src/editor/app/scripts/editorAppProject";
import {formatMs, mean, median} from "./_harness";
import {bootEditor} from "./editorAppFrames/editorBoot";
import {EDITOR_SCENARIOS} from "./editorAppFrames/editorScenarios";
import type {EditorScenario} from "./editorAppFrames/editorScenarios";

const SIZES = [{widthPx: 1600, heightPx: 900}, {widthPx: 2560, heightPx: 1440}];
const PROJECT = "demo/2d";
const GRAPH = "blueprints/playerMovement.blueprint.json";
const WORKSPACE_STEPS = 4000;
const SETTLE_STEPS = 200;
const MEASURED_FRAMES = 120;
const WARMUP_FRAMES = 20;
const FRAME_GAP_MS = 4;
const SIZE_FLAG = "--size";
const SIZE_SEPARATOR = "x";
const NAME_COLUMN_WIDTH = 14;
const NO_TIME_MS = 0;

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

interface SystemTimer {
    readonly name: string;
    elapsedMs: number;
    readonly frameMs: number[];
}

function timeSystem(world: World, systemClass: SystemCtor<System>, name: string): SystemTimer {
    const system = world.tryGetSystem(systemClass)!;
    const timer: SystemTimer = {name, elapsedMs: NO_TIME_MS, frameMs: []};
    const update = system.onUpdate.bind(system);
    system.onUpdate = () => {
        const startMs = performance.now();
        update();
        timer.elapsedMs += performance.now() - startMs;
    };
    return timer;
}

async function stepFor(world: World, steps: number, until: () => boolean = () => false): Promise<void> {
    for (let step = 0; step < steps && !until(); step++) {
        world.step();
        await sleep(FRAME_GAP_MS);
    }
}

async function openGraph(world: World): Promise<void> {
    const project = world.resources.getOrCreate(EditorAppProject);
    await stepFor(world, WORKSPACE_STEPS, () => project.workspace !== undefined && project.workspace.entities.length > 0);
    await stepFor(world, SETTLE_STEPS);
    project.blueprints.open(GRAPH);
    await stepFor(world, SETTLE_STEPS);
    project.blueprints.canvas()?.frameAll();
    await stepFor(world, SETTLE_STEPS);
}

function summary(timer: SystemTimer): string {
    return `${timer.name} median ${formatMs(median(timer.frameMs))} ms  mean ${formatMs(mean(timer.frameMs))} ms`;
}

async function measure(world: World, timers: readonly SystemTimer[], scenario: EditorScenario): Promise<string> {
    await scenario.start(world);
    for (const timer of timers) timer.frameMs.length = 0;
    for (let frame = 0; frame < WARMUP_FRAMES + MEASURED_FRAMES; frame++) {
        const input = world.resources.getOrCreate(Input);
        for (const event of scenario.eventsOfFrame(world, frame)) input.enqueue(event);
        for (const timer of timers) timer.elapsedMs = NO_TIME_MS;
        world.step();
        if (frame >= WARMUP_FRAMES) for (const timer of timers) timer.frameMs.push(timer.elapsedMs);
        await sleep(FRAME_GAP_MS);
    }
    await scenario.stop(world);
    await stepFor(world, SETTLE_STEPS);
    return `${scenario.name.padEnd(NAME_COLUMN_WIDTH)} ${timers.map(summary).join("   ")}`;
}

async function runSize(sizeText: string): Promise<void> {
    const [widthPx, heightPx] = sizeText.split(SIZE_SEPARATOR).map(Number);
    const {world} = await bootEditor({widthPx, heightPx}, PROJECT);
    await openGraph(world);
    const timers = [timeSystem(world, UiLayoutSystem, "layout"), timeSystem(world, UiDrawListSystem, "draw list")];
    console.log(`${widthPx}x${heightPx}`);
    for (const scenario of EDITOR_SCENARIOS) console.log(`  ${await measure(world, timers, scenario)}`);
    process.exit(0);
}

async function main(): Promise<void> {
    const sizeIndex = process.argv.indexOf(SIZE_FLAG);
    if (sizeIndex >= 0) return await runSize(process.argv[sizeIndex + 1]);
    for (const size of SIZES) {
        const child = Bun.spawn(["bun", __filename, SIZE_FLAG, `${size.widthPx}${SIZE_SEPARATOR}${size.heightPx}`], {stdout: "inherit", stderr: "inherit"});
        await child.exited;
    }
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
