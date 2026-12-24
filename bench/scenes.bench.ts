import {spawn} from "child_process";
import {mkdtempSync, readSync, writeFileSync, writeSync} from "fs";
import {tmpdir} from "os";
import {join, resolve} from "path";
import {mean, median} from "./_harness";
import {detectGc, runtimeLabel} from "./benchRuntime";
import {processorWork, processWork} from "./processorWork";
import type {ProcessorWork, ProcessWork} from "./processorWork";
import type {BenchBackend} from "./scenes/benchOutput";
import type {BenchScene} from "./scenes/benchScene";
import {CROWD_SCENES} from "./scenes/crowdScenes";
import {DEMO_SCENES} from "./scenes/demoScenes";
import {GAME_SCENES} from "./scenes/gameScenes";
import {NETWORK_SCENE} from "./scenes/networkScene";
import {PARTICLE_SCENES} from "./scenes/particleScenes";
import {PATH_SCENES} from "./scenes/pathScenes";
import {TILE_MAP_SCENES} from "./scenes/tileMapScenes";

const SCENE_FILE = join("bench", "scenes.bench.ts");
const MODULE_BUNDLE_NAME = "[name].mjs";
const REPO = resolve(__dirname, "..");
const MEASURE_FLAG = "--measure";
const GARBAGE_FLAG = "--garbage";
const CROWD_FLAG = "--crowd";
const CAPACITY_FLAG = "--capacity";
const NODE_FLAG = "--node";
const RESULT_MARK = "RESULT ";
const COUNT_MARK = "COUNT";
const COUNTED = "\n";
const NODE_ARGUMENTS = ["--expose-gc"];
const STANDARD_INPUT = 0, STANDARD_OUTPUT = 1;
const GARBAGE_START_MARK = "GARBAGE START", GARBAGE_END_MARK = "GARBAGE END";
const STANDARD_ERROR = 2;
const DEFAULT_ROUNDS = 3;
const WARM_UP_FRAMES: Readonly<Record<BenchBackend, number>> = {gpu: 1200, cells: 1200, pixels: 240};
const MEASURED_FRAMES = 240;
const MIDDLE = 0.5;
const P95 = 0.95;
const GIGAHERTZ = 4;
const MEGACYCLES_PER_FRAME = GIGAHERTZ * 1000 / 60;
const CAPACITY_TRIES = 6;
const CAPACITY_TOLERANCE = 0.05;
const MAX_CROWD_GROWTH = 8;
const UNKNOWN = "-";
const NAME_COLUMN = 28, NUMBER_COLUMN = 11;

interface SceneResult {
    readonly name: string;
    readonly openMs: number | undefined;
    readonly meanMegacycles?: number;
    readonly meanMegainstructions?: number;
    readonly meanMs: number;
    readonly p95Ms: number;
    readonly medianMegacycles: number;
    readonly p95Megacycles: number;
    readonly megainstructions: number;
    readonly entities: number;
    readonly lastFrame: string;
}

type ResultNumber = Exclude<keyof SceneResult, "name" | "lastFrame">;

interface SceneCase {
    readonly name: string;
    readonly scene: BenchScene;
    readonly backend: BenchBackend;
}

function optionOf(flag: string): string | undefined {
    const index = process.argv.indexOf(flag);
    return index < 0 ? undefined : process.argv[index + 1];
}

function sceneCases(): SceneCase[] {
    return [...GAME_SCENES, ...DEMO_SCENES, NETWORK_SCENE, ...CROWD_SCENES, ...PARTICLE_SCENES, ...TILE_MAP_SCENES, ...PATH_SCENES].flatMap(scene =>
        scene.backends.map(backend => ({name: scene.backends.length === 1 ? scene.name : `${scene.name}, ${backend}`, scene, backend})));
}

function workSince(before: ProcessorWork): ProcessorWork {
    const after = processorWork();
    return {threadMs: after.threadMs - before.threadMs, megacycles: after.megacycles - before.megacycles, megainstructions: after.megainstructions - before.megainstructions};
}

function shareOf(frames: readonly ProcessorWork[], field: keyof ProcessorWork, share: number): number {
    return frames.map(frame => frame[field]).sort((a, b) => a - b)[Math.floor(frames.length * share)];
}

function countedByParent(): void {
    writeSync(STANDARD_OUTPUT, `${COUNT_MARK}\n`);
    readSync(STANDARD_INPUT, new Uint8Array(COUNTED.length));
}

async function measure(name: string): Promise<void> {
    const found = sceneCases().find(each => each.name === name);
    if (found === undefined) throw new Error(`no scene is named "${name}"`);
    const crowd = optionOf(CROWD_FLAG), measuresGarbage = process.argv.includes(GARBAGE_FLAG);
    const {game, beforeFrame} = await found.scene.start(found.backend, crowd === undefined ? undefined : Number(crowd));
    const gc = detectGc(), frames: ProcessorWork[] = [], warmUpFrames = found.scene.warmUpFrames ?? WARM_UP_FRAMES[found.backend];
    for (let frame = 0; frame < warmUpFrames + MEASURED_FRAMES; frame++) {
        if (frame === warmUpFrames) {
            gc.collect();
            if (measuresGarbage) writeSync(STANDARD_ERROR, `${GARBAGE_START_MARK}\n`);
            countedByParent();
        }
        beforeFrame?.(frame);
        const before = processorWork();
        game.update();
        if (frame >= warmUpFrames) frames.push(workSince(before));
        await game.endFrame();
    }
    countedByParent();
    if (measuresGarbage) {
        gc.collect();
        writeSync(STANDARD_ERROR, `${GARBAGE_END_MARK}\n`);
    }
    const result: SceneResult = {
        name, openMs: game.openMs,
        meanMs: mean(frames.map(frame => frame.threadMs)), p95Ms: shareOf(frames, "threadMs", P95),
        medianMegacycles: shareOf(frames, "megacycles", MIDDLE), p95Megacycles: shareOf(frames, "megacycles", P95),
        megainstructions: mean(frames.map(frame => frame.megainstructions)), entities: game.entities, lastFrame: game.lastFrameText(),
    };
    process.stdout.write(`${RESULT_MARK}${JSON.stringify(result)}\n`, () => process.exit(0));
}

const bundles = new Map<string, Promise<string>>();

async function bundleOf(checkout: string): Promise<string> {
    const target = process.argv.includes(NODE_FLAG) ? "node" : "bun", outdir = mkdtempSync(join(tmpdir(), "scenes-bench-"));
    const built = await Bun.build({entrypoints: [join(checkout, SCENE_FILE)], target, outdir, naming: MODULE_BUNDLE_NAME});
    return built.outputs[0].path;
}

function bundleOnce(checkout: string): Promise<string> {
    const bundle = bundles.get(checkout) ?? bundleOf(checkout);
    bundles.set(checkout, bundle);
    return bundle;
}

async function child(checkout: string, name: string, extra: readonly string[] = [], environment: NodeJS.ProcessEnv = {}): Promise<{result: SceneResult; log: string}> {
    const node = optionOf(NODE_FLAG), counts: ProcessWork[] = [], bundle = await bundleOnce(checkout);
    const running = spawn(node ?? process.execPath, [...(node === undefined ? [] : NODE_ARGUMENTS), bundle, MEASURE_FLAG, name, ...extra], {cwd: checkout, env: {...process.env, ...environment}});
    let output = "", log = "";
    running.stdout.setEncoding("utf8").on("data", (text: string) => {
        output += text;
        while (counts.length < output.split(`${COUNT_MARK}\n`).length - 1) {
            counts.push(processWork(running.pid!));
            running.stdin.write(COUNTED);
        }
    });
    running.stderr.setEncoding("utf8").on("data", (text: string) => log += text);
    await new Promise(done => running.on("close", done));
    const line = output.split("\n").find(each => each.startsWith(RESULT_MARK));
    if (line === undefined) throw new Error(`${name} gave no result in ${checkout}:\n${log}`);
    const perFrame = (field: keyof ProcessWork): number => (counts[1][field] - counts[0][field]) / MEASURED_FRAMES;
    return {result: {...JSON.parse(line.slice(RESULT_MARK.length)) as SceneResult, meanMegacycles: perFrame("megacycles"), meanMegainstructions: perFrame("megainstructions")}, log};
}

async function garbageKbPerFrame(checkout: string, name: string): Promise<number> {
    const {log} = await child(checkout, name, [GARBAGE_FLAG], {BUN_JSC_logGC: "1"});
    const measured = log.slice(log.indexOf(GARBAGE_START_MARK), log.indexOf(GARBAGE_END_MARK));
    return [...measured.matchAll(/ca=([\d.]+)kb/g)].reduce((sum, match) => sum + Number(match[1]), 0) / MEASURED_FRAMES;
}

async function crowdInBudget(checkout: string, name: string, firstCrowd: number): Promise<number> {
    let crowd = firstCrowd;
    for (let attempt = 0; attempt < CAPACITY_TRIES; attempt++) {
        const {result} = await child(checkout, name, [CROWD_FLAG, String(crowd)]), share = MEGACYCLES_PER_FRAME / result.medianMegacycles;
        if (Math.abs(share - 1) < CAPACITY_TOLERANCE) break;
        crowd = Math.max(1, Math.round(crowd * Math.min(share, MAX_CROWD_GROWTH)));
    }
    return crowd;
}

function column(value: number | string, width: number = NUMBER_COLUMN): string {
    return (typeof value === "number" ? value.toFixed(value < 100 ? 2 : 0) : value).padStart(width);
}

function spreadOf(values: readonly number[]): string {
    return `±${((Math.max(...values) - Math.min(...values)) / 2 / median([...values]) * 100).toFixed(0)}%`;
}

function middle(results: readonly SceneResult[], field: ResultNumber): number {
    return median(results.map(result => result[field] ?? Number.NaN));
}

function gainOf(before: readonly SceneResult[], now: readonly SceneResult[], field: ResultNumber): string {
    return `${(middle(before, field) / middle(now, field)).toFixed(2)}x`;
}

async function report(): Promise<void> {
    const only = new RegExp(optionOf("--only") ?? "."), rounds = Number(optionOf("--rounds") ?? DEFAULT_ROUNDS), against = optionOf("--against");
    const cases = sceneCases().filter(each => only.test(each.name)), all: Record<string, unknown>[] = [];
    const compared = process.platform !== "darwin" ? "meanMs" : process.argv.includes(NODE_FLAG) ? "meanMegacycles" : "medianMegacycles";
    console.log(`${optionOf(NODE_FLAG) ?? runtimeLabel()}, ${rounds} rounds of ${MEASURED_FRAMES} frames, millions of cycles and thread CPU time per frame${against === undefined ? "" : `, before = ${against}`}`);
    console.log(`${"scene".padEnd(NAME_COLUMN)}${[compared === "meanMs" ? "ms" : "Mcycles", "spread", "Minstr", "p95", "ms", "p95 ms", "open ms", "entities", ...(against === undefined ? [] : ["before", "spread", "gain", "instr gain"])].map(title => column(title)).join("")}`);
    for (const {name, scene} of cases) {
        const now: SceneResult[] = [], before: SceneResult[] = [];
        for (let round = 0; round < rounds; round++) {
            const runs = [async () => now.push((await child(REPO, name)).result)];
            if (against !== undefined) runs.push(async () => before.push((await child(resolve(against), name)).result));
            for (const run of round % 2 === 0 ? runs : runs.reverse()) await run();
        }
        const last = now[0];
        const row = [middle(now, compared), spreadOf(now.map(result => result[compared]!)), middle(now, "meanMegainstructions"), process.argv.includes(NODE_FLAG) ? UNKNOWN : middle(now, "p95Megacycles"),
            middle(now, "meanMs"), middle(now, "p95Ms"), last.openMs === undefined ? UNKNOWN : middle(now, "openMs"), String(last.entities)];
        if (against !== undefined) {
            row.push(middle(before, compared), spreadOf(before.map(result => result[compared]!)), gainOf(before, now, compared), gainOf(before, now, "meanMegainstructions"));
            if (before[0].lastFrame !== last.lastFrame) row.push(`  other content: ${before[0].lastFrame} before, ${last.lastFrame} now`);
        }
        const garbageKb = process.argv.includes(GARBAGE_FLAG) ? await garbageKbPerFrame(REPO, name) : undefined;
        const capacity = process.argv.includes(CAPACITY_FLAG) && scene.crowd !== undefined ? await crowdInBudget(REPO, name, scene.crowd) : undefined;
        console.log(`${name.padEnd(NAME_COLUMN)}${row.map(value => column(value)).join("")}${garbageKb === undefined ? "" : `  ${garbageKb.toFixed(0)} KB garbage`}${capacity === undefined ? "" : `  ${capacity} fit in a frame`}`);
        all.push({name, now, before, garbageKb, capacity});
    }
    const file = optionOf("--json");
    if (file !== undefined) writeFileSync(file, JSON.stringify(all, null, 1));
}

const measured = optionOf(MEASURE_FLAG);
void (measured === undefined ? report() : measure(measured)).catch(error => {
    console.error(error);
    process.exit(1);
});
