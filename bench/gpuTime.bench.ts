import {existsSync, mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join, resolve} from "path";
import {median} from "./_harness";
import type {PassTime} from "./gpu/passTimer";
import type {GpuRun, GpuTimes} from "./gpu/playInWorker";

const REPO = resolve(__dirname, "..");
const SITE = join(REPO, "dist", "web-prod");
const CLI = join(REPO, "src", "toolchain", "cli.ts");
const PLAY_MODULE = join(__dirname, "gpu", "playInWorker.ts");
const WORKER_MAIN = /main\.web-gpu\.worker\.ts$/;
const WORLD_LINE = /(const world = [^\n]*createDebugWorld\(\);)/;
const BROWSERS = ["Google Chrome", "Brave Browser", "Chromium", "Microsoft Edge"].map(name => `/Applications/${name}.app/Contents/MacOS/${name}`);
const DEFAULT_SIZES = "1920x1080,2560x1664";
const ISOLATED = {"Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cache-Control": "no-store"};
const RESULT_PATH = "/gpu-times";
const NOT_FOUND = 404;
const P95 = 0.95;
const TIMEOUT_MS = 180_000;
const UNCAPPED_FLAGS = ["--disable-gpu-vsync", "--disable-frame-rate-limit"];
const NAME_COLUMN = 24, NUMBER_COLUMN = 12;

const SCENES: readonly {readonly scene: string, readonly demo: string}[] = [
    {scene: "swarm late wave", demo: "swarm"},
    {scene: "marble bumper alley", demo: "marble"},
    {scene: "3d demo", demo: "3d"},
    {scene: "3d bugatti", demo: "3d"},
];

function optionOf(flag: string): string | undefined {
    const index = process.argv.indexOf(flag);
    return index < 0 ? undefined : process.argv[index + 1];
}

function browserPath(): string {
    const path = optionOf("--browser") ?? BROWSERS.find(existsSync);
    if (path === undefined) throw new Error("name a Chromium browser with --browser <path>");
    return path;
}

async function playingWorker(demo: string, run: GpuRun): Promise<string> {
    const built = await Bun.build({
        entrypoints: [join(REPO, "demo", demo, "generated", "main.web-gpu.worker.ts")],
        target: "browser",
        minify: true,
        define: {GPU_RUN: JSON.stringify(run)},
        plugins: [{
            name: "play the scene and time its passes",
            setup: build => void build.onLoad({filter: WORKER_MAIN}, async ({path}) => ({
                loader: "ts",
                contents: `import {playAndReport} from ${JSON.stringify(PLAY_MODULE)};\n${(await Bun.file(path).text()).replace(WORLD_LINE, "$1\n    playAndReport(world);")}`,
            })),
        }],
    });
    return built.outputs[0].text();
}

async function timesOf(demo: string, run: GpuRun, widthPx: number, heightPx: number): Promise<GpuTimes> {
    const worker = await playingWorker(demo, run), frame = `<body style="margin:0"><iframe src="/${demo}/?autostart=1&backend=gpu" style="border:0;width:${widthPx}px;height:${heightPx}px">`;
    let received: (times: GpuTimes) => void = () => undefined;
    const times = new Promise<GpuTimes>(done => received = done);
    const server = Bun.serve({port: 0, maxRequestBodySize: Number.MAX_SAFE_INTEGER, fetch: async request => {
        const path = decodeURIComponent(new URL(request.url).pathname);
        if (path === RESULT_PATH) {
            received(await request.json() as GpuTimes);
            return new Response();
        }
        if (path === "/") return new Response(frame, {headers: {...ISOLATED, "Content-Type": "text/html"}});
        if (path.endsWith("gpu.worker.js")) return new Response(worker, {headers: {...ISOLATED, "Content-Type": "text/javascript"}});
        const file = Bun.file(join(SITE, path.endsWith("/") ? `${path}index.html` : path));
        return await file.exists() ? new Response(file, {headers: ISOLATED}) : new Response(undefined, {status: NOT_FOUND});
    }});
    const profile = mkdtempSync(join(tmpdir(), "gpu-time-"));
    const browser = Bun.spawn([browserPath(), "--headless=new", "--enable-webgpu-developer-features", "--no-first-run", `--window-size=${widthPx},${heightPx * 2}`, `--user-data-dir=${profile}`,
        ...(run.uncapped ? UNCAPPED_FLAGS : []), `http://127.0.0.1:${server.port}/`], {stdout: "ignore", stderr: "ignore"});
    try {
        return await Promise.race([times, new Promise<never>((_, fail) => setTimeout(() => fail(new Error(`${run.scene} sent no times`)), TIMEOUT_MS))]);
    } finally {
        browser.kill();
        await browser.exited;
        await server.stop(true);
        rmSync(profile, {recursive: true, force: true});
    }
}

function addedMs(passes: readonly PassTime[]): number[] {
    let lastEndMs = 0;
    return passes.map(({startMs, endMs}) => {
        const added = Math.max(0, endMs - Math.max(startMs, lastEndMs));
        lastEndMs = Math.max(lastEndMs, endMs);
        return added;
    });
}

function shareOf(values: readonly number[], share: number): number {
    return [...values].sort((a, b) => a - b)[Math.floor(values.length * share)] ?? 0;
}

function column(text: string): string {
    return text.padStart(NUMBER_COLUMN);
}

function describe({framesPerSecond, frames, workerMs}: GpuTimes): string[] {
    const wholeMs = frames.map(passes => Math.max(...passes.map(pass => pass.endMs)) - Math.min(...passes.map(pass => pass.startMs)));
    const added = frames.map(addedMs), labels = [...new Set(frames.flatMap(passes => passes.map(pass => pass.label)))];
    const line = (name: string, values: readonly number[], count: string = ""): string => `  ${name.padEnd(NAME_COLUMN)}${column(median([...values]).toFixed(3))}${column(shareOf(values, P95).toFixed(3))}  ${count}`;
    return [
        `  ${framesPerSecond.toFixed(1)} frames/s, ${frames.length} frames timed`,
        `  ${"".padEnd(NAME_COLUMN)}${column("median ms")}${column("p95 ms")}`,
        line("graphics card, frame", wholeMs),
        ...labels.map(label => {
            const ofLabel = (frame: number): number[] => added[frame].filter((_, pass) => frames[frame][pass].label === label), perFrame = frames.map((_, frame) => ofLabel(frame));
            return line(`  ${label}`, perFrame.map(times => times.reduce((sum, ms) => sum + ms, 0)), `${median(perFrame.map(times => times.length))} a frame`);
        }),
        line("worker, frame", workerMs),
    ];
}

async function main(): Promise<void> {
    const only = new RegExp(optionOf("--only") ?? "."), sizes = (optionOf("--sizes") ?? DEFAULT_SIZES).split(",").map(size => size.split("x").map(Number));
    if (!process.argv.includes("--no-build")) Bun.spawnSync([process.execPath, CLI, "build", "--target", "web", "--prod"], {cwd: REPO, stdout: "ignore", stderr: "inherit"});
    for (const {scene, demo} of SCENES.filter(each => only.test(each.scene))) {
        for (const [widthPx, heightPx] of sizes) {
            for (const uncapped of [false, true]) {
                console.log(`${scene}, ${widthPx}x${heightPx}, ${uncapped ? "without a frame limit" : "as played"}`);
                const times = await timesOf(demo, {scene, uncapped}, widthPx, heightPx);
                console.log((times.error === undefined ? describe(times) : [`  ${times.error}`]).join("\n"));
            }
        }
    }
}

void main();
