import {writeFileSync} from "fs";
import {encodePng} from "../src/engine/assets/image/png";
import type {System, World} from "../src/engine/core";
import type {SystemCtor} from "../src/engine/core/system";
import {UiDrawListSystem, UiLayoutSystem} from "../src/engine/ui";
import {Input} from "../src/engine/input";
import {nodeDeflate} from "../src/hosts/terminal/nodePlatform";
import {EditorAppProject} from "../src/editor/app/scripts/editorAppProject";
import {PixelFramebuffer} from "../src/backends/pixels/pixelFramebuffer";
import {MS_PER_SECOND} from "../src/engine/math";
import {formatMs, mean, median} from "./_harness";
import {bootEditor} from "./editorAppFrames/editorBoot";
import type {BootedEditor} from "./editorAppFrames/editorBoot";
import {EDITOR_SCENARIOS} from "./editorAppFrames/editorScenarios";
import type {EditorScenario} from "./editorAppFrames/editorScenarios";
import {measureGpuUiBuild} from "./editorAppFrames/gpuUiBuild";

const SIZES = [{widthPx: 1600, heightPx: 900}, {widthPx: 2560, heightPx: 1440}];
const PROJECT = "demo/2d";
const GRAPH = "blueprints/playerMovement.blueprint.json";
const WORKSPACE_STEPS = 4000;
const SETTLE_STEPS = 200;
const ZOOM_SETTLE_STEPS = 20;
const MEASURED_FRAMES = 120;
const WARMUP_FRAMES = 20;
const FRAME_GAP_MS = 4;
const SIZE_FLAG = "--size";
const SCREENSHOT_FLAG = "--screenshot";
const SIZE_SEPARATOR = "x";
const BYTES_PER_MEGABYTE = 1024 * 1024;
const LOOP_IDLE_MS = 3000;
const LOOP_SETTLE_MS = 2000;

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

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

interface SystemTimer {
    readonly name: string;
    elapsedMs: number;
    readonly frameMs: number[];
}

function timeSystem(world: World, systemClass: SystemCtor<System>, name: string): SystemTimer {
    const system = world.tryGetSystem(systemClass)!;
    const timer: SystemTimer = {name, elapsedMs: 0, frameMs: []};
    const update = system.onUpdate.bind(system);
    system.onUpdate = () => {
        const startMs = performance.now();
        update();
        timer.elapsedMs += performance.now() - startMs;
    };
    return timer;
}

async function measure(editor: BootedEditor, timers: readonly SystemTimer[], scenario: EditorScenario): Promise<string> {
    const {world, presenter} = editor;
    await scenario.start(world);
    const times: number[] = [];
    for (const timer of timers) timer.frameMs.length = 0;
    let bytesBefore = presenter.presentedBytes;
    for (let frame = 0; frame < WARMUP_FRAMES + MEASURED_FRAMES; frame++) {
        if (frame === WARMUP_FRAMES) bytesBefore = presenter.presentedBytes;
        const input = world.resources.getOrCreate(Input);
        for (const event of scenario.eventsOfFrame(world, frame)) input.enqueue(event);
        for (const timer of timers) timer.elapsedMs = 0;
        const startMs = performance.now();
        world.step();
        if (frame >= WARMUP_FRAMES) {
            times.push(performance.now() - startMs);
            for (const timer of timers) timer.frameMs.push(timer.elapsedMs);
        }
        await sleep(FRAME_GAP_MS);
    }
    const megabytesPerFrame = (presenter.presentedBytes - bytesBefore) / MEASURED_FRAMES / BYTES_PER_MEGABYTE;
    await scenario.stop(world);
    await stepFor(world, SETTLE_STEPS);
    return `${scenario.name.padEnd(14)} median ${formatMs(median(times))} ms  mean ${formatMs(mean(times))} ms  presented ${megabytesPerFrame.toFixed(2)} MB/frame${timers.map(timer => `  ${timer.name} ${formatMs(median(timer.frameMs))} ms`).join("")}`;
}

async function idleLoopFramesPerSecond(world: World): Promise<string> {
    world.startLoop();
    await sleep(LOOP_SETTLE_MS);
    const framesBefore = world.time.frameCount, startMs = performance.now();
    await sleep(LOOP_IDLE_MS);
    const framesPerSecond = (world.time.frameCount - framesBefore) / ((performance.now() - startMs) / MS_PER_SECOND);
    const asleep = world.sleeping;
    world.pause();
    return `${"idle loop".padEnd(14)} ${framesPerSecond.toFixed(1)} frames/s${asleep ? ", asleep" : ""}`;
}

function saveScreenshot(world: World, path: string): void {
    const framebuffer = world.resources.get(PixelFramebuffer);
    const rgba = framebuffer.toPixelFrame().rgba;
    writeFileSync(path, encodePng(framebuffer.widthPx, framebuffer.heightPx, new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength), nodeDeflate));
}

async function runSize(sizeText: string): Promise<void> {
    const [widthPx, heightPx] = sizeText.split(SIZE_SEPARATOR).map(Number);
    const editor = await bootEditor({widthPx, heightPx}, PROJECT);
    await openGraph(editor.world);
    const screenshotIndex = process.argv.indexOf(SCREENSHOT_FLAG);
    if (screenshotIndex >= 0) saveScreenshot(editor.world, process.argv[screenshotIndex + 1]);
    console.log(`${widthPx}x${heightPx}`);
    const timers = [timeSystem(editor.world, UiLayoutSystem, "layout"), timeSystem(editor.world, UiDrawListSystem, "draw list")];
    for (const scenario of EDITOR_SCENARIOS) console.log(`  ${await measure(editor, timers, scenario)}`);
    console.log(`  ${await measureGpuUiBuild(editor.world, MEASURED_FRAMES, () => stepFor(editor.world, ZOOM_SETTLE_STEPS))}`);
    console.log(`  ${await idleLoopFramesPerSecond(editor.world)}`);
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
