import {readFileSync} from "fs";
import {dirname, join, resolve} from "path";
import {connectWorldWorker, STOPPED_STATUS} from "../../src/hosts/web";
import type {CellSurfaceSize, CellWorldDisplay, PixelSurfaceSize, PixelWorldDisplay, WorldWorker, WorldWorkerPage} from "../../src/hosts/web";
import type {CellFrame} from "../../src/backends/cells";
import {copyPixelFrame} from "../../src/backends/pixels";
import type {PixelFrame, PixelPresenterSize} from "../../src/backends/pixels";
import {Key, NO_MODIFIERS} from "../../src/engine/input";
import type {Modifiers} from "../../src/engine/input";
import {AUDIO_CHANNEL_NAME, AUDIO_CLIP_SIDECAR_SUFFIX, readAudioCommand} from "../../src/engine/audio";
import type {AudioCommand} from "../../src/engine/audio";
import {HostCommandReader} from "../../src/engine/hostCommands";
import type {HostCommandBatch} from "../../src/engine/hostCommands";
import {cellFrameLines, rgbCellCount} from "../support/cellFrameText";
import {pixelFrameShowsText, pixelRgbAt} from "../support/pixelFrameText";
import {nodePlatform} from "../../src/hosts/terminal";
import {BLACK_RGB} from "../../src/engine/rendering";
import type {RenderBackendKind} from "../../src/engine/rendering/renderBackend";
import {projectAssetManifestPath} from "../../src/hosts/web/projectAssetManifest";
import type {AssetManifestFile, ProjectAssetManifest} from "../../src/hosts/web/projectAssetManifest";
import {buildProjectAssetManifest, projectAssetRegistry} from "../../src/toolchain/build/projectAssets";
import {projectSlug, WEB_PROJECT_DIRECTORY, webBundleFile, webWorkerBundle, webWorkerMainFile} from "../../src/toolchain/projectLayout";
import {DEMO_3D_CONFIG_FILE} from "../../demo/3d/scripts/modelCatalog";
import {BYTES_PER_MB} from "../../src/engine/math/units";

const ROOT = resolve(__dirname, "..", "..");
const SHIM = join(ROOT, "tests", "support", "worldWorkerShim.ts");
const DEFAULT_DIST = "dist/web-prod";
const DIST_ARG = process.argv.indexOf("--dist");
const DIST = DIST_ARG < 0 ? undefined : resolve(process.argv[DIST_ARG + 1] ?? DEFAULT_DIST);
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const START = {columns: 120, rows: 40};
const RESIZED = {columns: 160, rows: 50};
const PIXELS_PER_SCREEN_UNIT_X = 8;
const PIXELS_PER_SCREEN_UNIT_Y = 16;
const PIXEL_START: PixelPresenterSize = {widthPx: START.columns * PIXELS_PER_SCREEN_UNIT_X, heightPx: START.rows * PIXELS_PER_SCREEN_UNIT_Y};
const PIXEL_RESIZED: PixelPresenterSize = {widthPx: RESIZED.columns * PIXELS_PER_SCREEN_UNIT_X, heightPx: RESIZED.rows * PIXELS_PER_SCREEN_UNIT_Y};
const SWARM_ARENA_SCREEN = {columns: 160, rows: 45};
const SWARM_PIXEL_START: PixelPresenterSize = {widthPx: SWARM_ARENA_SCREEN.columns * PIXELS_PER_SCREEN_UNIT_X, heightPx: SWARM_ARENA_SCREEN.rows * PIXELS_PER_SCREEN_UNIT_Y};
const RASTER_WORKERS = 3;
const TIMEOUT_MS = 20_000;
const LAZY_SPAWN_TIMEOUT_MS = 60_000;
const PRESS_INTERVAL_MS = 200;
const POLL_INTERVAL_MS = 10;
const FRAME_ARRIVAL_WINDOW_MS = 300;
const MIN_SCENE_CELL_DIVISOR = 50;
const SCENE_REGION_MARGIN_FRACTION = 0.25;
const ISOLATED = true;
const NOT_ISOLATED = false;
const SWARM_TITLE = "press ENTER to start";
const SWARM_HUD_WAVE = "WAVE";
const SWARM_PAUSE_MENU = "RESUME";
const FRAMES_PROVING_IT_RUNS = 30;
const GPU_DEMO_NAME = "the 3D demo (WebGPU)";
const WEBGPU_UNAVAILABLE = "WebGPU is unavailable in the world worker";
const PIXELS_FALLBACK_ADVICE = "?backend=pixels";

interface KeyChord {
    readonly key: Key;
    readonly modifiers: Modifiers;
    readonly label: string;
}

const CTRL_C: KeyChord = {key: Key.C, modifiers: CTRL, label: "Ctrl+C"};
const ESCAPE: KeyChord = {key: Key.Escape, modifiers: NO_MODIFIERS, label: "Esc"};
const LINE_SEPARATOR = "\n";
const PROJECT_MANIFEST_FILE = "jsengine.project.json";
const DEMO_2D_DIRECTORY = "demo/2d";
const DEMO_3D_DIRECTORY = "demo/3d";
const SWARM_DIRECTORY = "demo/swarm";
const AUDIO_DIRECTORY = "demo/audio";
const AUDIO_DEMO_NAME = "Audio gallery";
const BEEP_CLIP = "sounds/beep.wav";
const HUM_CLIP = "sounds/hum.wav";
const CLIP_FILE_SUFFIX = ".wav";
const HUM_SIDECAR = HUM_CLIP + AUDIO_CLIP_SIDECAR_SUFFIX;
const SHADER_FILE_SUFFIX = ".wgsl";
const REFERENCED_DATA_FILE_SUFFIXES: readonly string[] = [".prefab.json", SHADER_FILE_SUFFIX];

interface ManifestFiles {
    readonly startScene?: string;
    readonly resources?: readonly {readonly path: string}[];
}

interface ConfigModelJson {
    readonly prefab?: {readonly path?: string} | null;
}

interface Demo3dConfigJson {
    readonly fields: {readonly models: readonly ConfigModelJson[]};
}

function workerEntry(directory: string, backend: RenderBackendKind): string {
    if (DIST === undefined) return join(ROOT, directory, webWorkerMainFile(backend));
    const slug = projectSlug(directory);
    return join(DIST, slug, webBundleFile(webWorkerBundle(slug, backend)));
}

function projectFilesFolderOf(entry: string): string {
    return DIST === undefined ? dirname(dirname(entry)) : dirname(entry);
}

async function demo3dManifest(): Promise<ProjectAssetManifest> {
    const folder = join(ROOT, DEMO_3D_DIRECTORY);
    if (DIST === undefined) return buildProjectAssetManifest(folder, WEB_PROJECT_DIRECTORY, nodePlatform(), await projectAssetRegistry(folder));
    return JSON.parse(readFileSync(join(DIST, projectSlug(DEMO_3D_DIRECTORY), projectAssetManifestPath(WEB_PROJECT_DIRECTORY)), "utf8")) as ProjectAssetManifest;
}

function demo3dConfigModels(): readonly ConfigModelJson[] {
    return (projectFileJson(DEMO_3D_DIRECTORY, DEMO_3D_CONFIG_FILE) as Demo3dConfigJson).fields.models;
}

function log(message: string) {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

const ANY_MODEL_LOADING = "Loading ";

async function waitUntil(condition: () => boolean, timeoutMs: number = TIMEOUT_MS): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

abstract class RecordingDisplay {
    public readonly statuses: string[] = [];
    public readonly errors: string[] = [];
    public frames = 0;
    private readonly resizeListeners = new Set<() => void>();
    private readonly seenByPattern = new Map<string, boolean>();

    public onResize(listener: () => void): () => void {
        this.resizeListeners.add(listener);
        return () => {
            this.resizeListeners.delete(listener);
        };
    }

    public showStatus(text: string): void {
        this.statuses.push(text);
    }

    public hideStatus(): void {
    }

    public showError(text: string): void {
        this.errors.push(text);
    }

    public watch(pattern: string): void {
        this.seenByPattern.set(pattern, this.showing(pattern));
    }

    public shown(pattern: string): boolean {
        return this.seenByPattern.get(pattern) === true;
    }

    public statusShown(pattern: string): boolean {
        return this.statuses.some(status => status.includes(pattern));
    }

    public abstract showing(pattern: string): boolean;

    public abstract framePainted(): boolean;

    public abstract scenePainted(): boolean;

    public abstract sizeLabel(): string;

    protected recordFrame(onPresented: () => void): void {
        this.frames++;
        for (const [pattern, seen] of this.seenByPattern) if (!seen && this.showing(pattern)) this.seenByPattern.set(pattern, true);
        setTimeout(onPresented, 0);
    }

    protected notifyResize(): void {
        for (const listener of [...this.resizeListeners]) listener();
    }
}

class CellFrameDisplay extends RecordingDisplay implements CellWorldDisplay {
    private latest: CellFrame | undefined;
    private latestText = "";

    public constructor(private columns: number, private rows: number) {
        super();
    }

    public surfaceSize(): CellSurfaceSize {
        return {kind: "cells", columns: this.columns, rows: this.rows};
    }

    public presentCells(frame: CellFrame, onPresented: () => void): void {
        this.latest = frame;
        this.latestText = cellFrameLines(frame).join(LINE_SEPARATOR);
        this.recordFrame(onPresented);
    }

    public resize(columns: number, rows: number): void {
        this.columns = columns;
        this.rows = rows;
        this.notifyResize();
    }

    public showing(pattern: string): boolean {
        return this.latestText.includes(pattern);
    }

    public framePainted(): boolean {
        return this.latest !== undefined && this.latest.width === this.columns && this.latest.height === this.rows;
    }

    public scenePainted(): boolean {
        const frameCells = this.columns * this.rows;
        return this.latest !== undefined && rgbCellCount(this.latest) > frameCells / MIN_SCENE_CELL_DIVISOR;
    }

    public sizeLabel(): string {
        return `${this.columns}x${this.rows}`;
    }
}

class PixelFrameDisplay extends RecordingDisplay implements PixelWorldDisplay {
    private latest: PixelFrame | undefined;
    private size: PixelPresenterSize;

    public constructor(size: PixelPresenterSize) {
        super();
        this.size = size;
    }

    public surfaceSize(): PixelSurfaceSize {
        return {kind: "pixels", ...this.size};
    }

    public presentPixels(frame: PixelFrame, onPresented: () => void): void {
        this.latest = copyPixelFrame(frame);
        this.recordFrame(onPresented);
    }

    public resize(size: PixelPresenterSize): void {
        this.size = size;
        this.notifyResize();
    }

    public showing(pattern: string): boolean {
        return this.latest !== undefined && pixelFrameShowsText(this.latest, pattern);
    }

    public framePainted(): boolean {
        const frame = this.latest;
        return frame !== undefined && frame.widthPx === this.size.widthPx && frame.heightPx === this.size.heightPx
            && frame.pixelsPerScreenUnitX === PIXELS_PER_SCREEN_UNIT_X && frame.pixelsPerScreenUnitY === PIXELS_PER_SCREEN_UNIT_Y;
    }

    public scenePainted(): boolean {
        const frame = this.latest;
        if (frame === undefined) return false;
        const left = Math.floor(frame.widthPx * SCENE_REGION_MARGIN_FRACTION), right = frame.widthPx - left;
        const top = Math.floor(frame.heightPx * SCENE_REGION_MARGIN_FRACTION), bottom = frame.heightPx - top;
        let painted = 0;
        for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) if (pixelRgbAt(frame, x, y) !== BLACK_RGB) painted++;
        }
        return painted > (right - left) * (bottom - top) / MIN_SCENE_CELL_DIVISOR;
    }

    public sizeLabel(): string {
        return `${this.size.widthPx}x${this.size.heightPx} px`;
    }
}

type TestDisplay = CellFrameDisplay | PixelFrameDisplay;

class Page {
    public readonly errors: string[] = [];
    public readonly fetched: string[] = [];
    public readonly audioMessages: AudioCommand[][] = [];
    public terminated = false;
    private readonly worker: Worker;
    private readonly connection: WorldWorkerPage;

    public constructor(entry: string, name: string, public readonly display: TestDisplay, isolated: boolean, requestedRasterWorkers?: number) {
        this.worker = new Worker(entry, {
            type: "module",
            preload: [SHIM],
            env: {
                ...process.env,
                JSENGINE_VERIFY_ISOLATED: isolated ? "1" : "0",
                JSENGINE_VERIFY_FILES: projectFilesFolderOf(entry),
                ...(DIST === undefined ? {} : {JSENGINE_VERIFY_DIST: DIST}),
            },
        } as WorkerOptions);
        this.worker.addEventListener("error", event => this.errors.push(event.message));
        this.worker.addEventListener("message", event => {
            const message = event.data as {type?: unknown, url?: unknown};
            if (message?.type === "verify-fetch" && typeof message.url === "string") this.fetched.push(message.url);
        });
        const worker = this.worker as unknown as WorldWorker;
        const terminate = worker.terminate.bind(worker);
        worker.terminate = () => {
            this.terminated = true;
            terminate();
        };
        this.connection = connectWorldWorker(display, worker, {name, requestedRasterWorkers});
        this.connection.onHostCommands(message => this.audioMessages.push(audioCommandsOf(message)));
    }

    public audioCommands(): AudioCommand[] {
        return this.audioMessages.flat();
    }

    public press(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.connection.input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
        this.connection.input.enqueue({type: "keyUp", key, ...modifiers});
    }

    public failedLines(): string {
        return this.display.errors.join(" | ");
    }

    public async quit(label: string, chord: KeyChord = CTRL_C): Promise<void> {
        this.press(chord.key, chord.modifiers);
        const stopped = await waitUntil(() => this.display.statusShown(STOPPED_STATUS));
        expect(stopped && this.terminated, `${label}: ${chord.label} quit, the page shows "Stopped" and terminated the worker`);
        this.expectNoErrors(label);
    }

    public async expectRunningAfter(label: string, chord: KeyChord): Promise<void> {
        const framesBefore = this.display.frames;
        this.press(chord.key, chord.modifiers);
        const framesArrived = await waitUntil(() => this.display.frames >= framesBefore + FRAMES_PROVING_IT_RUNS);
        expect(framesArrived && this.running(), `${label}: ${chord.label} left the game running (${this.display.frames - framesBefore} more frames)`);
    }

    public running(): boolean {
        return !this.terminated && !this.display.statusShown(STOPPED_STATUS);
    }

    public close(label: string): void {
        this.dispose();
        expect(this.terminated, `${label}: closing the page terminated the worker`);
        this.expectNoErrors(label);
    }

    private expectNoErrors(label: string): void {
        const failed = this.failedLines();
        expect(this.errors.length === 0 && failed.length === 0, `${label}: no worker errors${this.errors.length + failed.length > 0 ? ": " + [...this.errors, failed].join(" | ") : ""}`);
    }

    public dispose(): void {
        this.connection.close();
    }
}

function audioCommandsOf(batch: HostCommandBatch): AudioCommand[] {
    const reader = new HostCommandReader(), commands: AudioCommand[] = [];
    reader.reset(batch);
    while (reader.next()) if (reader.channel === AUDIO_CHANNEL_NAME) commands.push(readAudioCommand(reader));
    return commands;
}

function sameBytes(bytes: ArrayBuffer, expected: Uint8Array): boolean {
    return Buffer.from(bytes).equals(expected);
}

function loadedClipIndex(commands: readonly AudioCommand[], bytes: Uint8Array): number {
    return commands.findIndex(command => command.kind === "loadClip" && sameBytes(command.bytes, bytes));
}

function clipOf(command: AudioCommand): number | undefined {
    return command.kind === "loadClip" || command.kind === "play" ? command.clip : undefined;
}

function loadedThenPlayedInOneMessage(page: Page, bytes: Uint8Array): boolean {
    return page.audioMessages.some(commands => {
        const loaded = loadedClipIndex(commands, bytes);
        return loaded >= 0 && commands.some((command, index) => index > loaded && command.kind === "play" && command.clip === clipOf(commands[loaded]));
    });
}

function playedThenLoaded(page: Page, bytes: Uint8Array): boolean {
    const commands = page.audioCommands(), loaded = loadedClipIndex(commands, bytes);
    return loaded >= 0 && commands.some((command, index) => index < loaded && command.kind === "play" && command.clip === clipOf(commands[loaded]));
}

function projectFileBytes(directory: string, path: string): Uint8Array {
    return new Uint8Array(readFileSync(join(ROOT, directory, path)));
}

function referencedDataPathsIn(json: unknown): string[] {
    if (Array.isArray(json)) return json.flatMap(referencedDataPathsIn);
    if (typeof json !== "object" || json === null) return [];
    const path = (json as {readonly path?: unknown}).path;
    if (typeof path === "string" && REFERENCED_DATA_FILE_SUFFIXES.some(suffix => path.endsWith(suffix))) return [path];
    return Object.values(json).flatMap(referencedDataPathsIn);
}

function projectFileJson(directory: string, path: string): unknown {
    return JSON.parse(readFileSync(join(ROOT, directory, path), "utf8"));
}

function projectFileUrls(directory: string): string[] {
    const manifest = projectFileJson(directory, PROJECT_MANIFEST_FILE) as ManifestFiles;
    const resourcePaths = (manifest.resources ?? []).map(resource => resource.path);
    const scenePaths = manifest.startScene === undefined ? [] : [manifest.startScene];
    const referencedPaths = [...resourcePaths, ...scenePaths].flatMap(path => referencedDataPathsIn(projectFileJson(directory, path)));
    return [...new Set([...resourcePaths, ...scenePaths, ...referencedPaths])].map(path => encodeURI(path));
}

function expectProjectFilesFetched(page: Page, label: string, directory: string): void {
    const wanted = projectFileUrls(directory);
    const missing = wanted.filter(url => !page.fetched.includes(url));
    expect(wanted.length > 1 && missing.length === 0,
        `${label}: the worker loaded its resources, start scene, prefabs and shaders from files (${wanted.join(", ")}${missing.length > 0 ? "; missing " + missing.join(", ") : ""})`);
}

function expectShadersFetched(page: Page, label: string, directory: string): void {
    const shaderUrls = projectFileUrls(directory).filter(url => url.endsWith(SHADER_FILE_SUFFIX));
    expect(shaderUrls.length > 0 && shaderUrls.every(url => page.fetched.includes(url)), `${label}: the worker fetched the surface shaders its config asset names (${shaderUrls.join(", ")})`);
}

async function verifyResize(page: Page, label: string, resize: () => void): Promise<void> {
    resize();
    expect(await waitUntil(() => page.display.framePainted()), `${label}: repainted at the new size (${page.display.sizeLabel()})`);
}

async function verify2d(label: string, entry: string, display: TestDisplay, resize: () => void): Promise<void> {
    const page = new Page(entry, "the 2D demo", display, NOT_ISOLATED);
    try {
        expect(await waitUntil(() => display.framePainted()), `${label}: a frame of the page's size (${display.sizeLabel()}) painted on start`);
        expect(await waitUntil(() => display.showing("FPS:")), `${label}: the FPS label rendered`);
        expectProjectFilesFetched(page, label, DEMO_2D_DIRECTORY);
        const framesBefore = display.frames;
        await sleep(FRAME_ARRIVAL_WINDOW_MS);
        expect(display.frames > framesBefore, `${label}: frames keep arriving (${display.frames - framesBefore} frame messages in ${FRAME_ARRIVAL_WINDOW_MS} ms)`);
        await verifyResize(page, label, resize);
        await page.quit(label);
    } finally {
        page.dispose();
    }
}

async function verifySwarm(label: string, entry: string, display: TestDisplay, resize: () => void): Promise<void> {
    const page = new Page(entry, "Swarm", display, NOT_ISOLATED);
    try {
        expect(await waitUntil(() => display.framePainted()), `${label}: a frame of the page's size (${display.sizeLabel()}) painted on start`);
        expect(await waitUntil(() => display.showing(SWARM_TITLE)), `${label}: the title "${SWARM_TITLE}" rendered`);
        expect(!display.showing(SWARM_HUD_WAVE), `${label}: the title screen shows no "${SWARM_HUD_WAVE}"`);
        expectProjectFilesFetched(page, label, SWARM_DIRECTORY);
        page.press(Key.Enter);
        expect(await waitUntil(() => display.showing(SWARM_HUD_WAVE)), `${label}: Enter started a game and the HUD shows "${SWARM_HUD_WAVE}"`);
        await verifyResize(page, label, resize);
        await page.expectRunningAfter(label, CTRL_C);
        page.press(ESCAPE.key, ESCAPE.modifiers);
        expect(await waitUntil(() => display.showing(SWARM_PAUSE_MENU)) && page.running(), `${label}: the game still answers keys, ${ESCAPE.label} opened the pause menu`);
        page.close(label);
    } finally {
        page.dispose();
    }
}

async function verifyAudio(label: string, entry: string, display: TestDisplay): Promise<void> {
    const page = new Page(entry, AUDIO_DEMO_NAME, display, NOT_ISOLATED);
    const beep = projectFileBytes(AUDIO_DIRECTORY, BEEP_CLIP), hum = projectFileBytes(AUDIO_DIRECTORY, HUM_CLIP);
    try {
        expect(await waitUntil(() => display.framePainted()), `${label}: a frame of the page's size (${display.sizeLabel()}) painted on start`);
        expect(await waitUntil(() => page.audioMessages.length > 0), `${label}: the first presentation sent a hostCommands message (${page.audioMessages.length})`);
        expect(page.fetched.includes(encodeURI(BEEP_CLIP)) && !page.fetched.includes(encodeURI(HUM_CLIP)),
            `${label}: ${BEEP_CLIP} was fetched up front and ${HUM_CLIP} was not fetched at start (${page.fetched.filter(url => url.endsWith(CLIP_FILE_SUFFIX)).join(", ")})`);
        expect(page.fetched.includes(encodeURI(HUM_SIDECAR)), `${label}: the sidecar ${HUM_SIDECAR} that keeps the hum lazy was fetched up front`);
        page.press(Key.Space);
        expect(await waitUntil(() => loadedThenPlayedInOneMessage(page, beep)), `${label}: Space sent one hostCommands message with LOAD_CLIP holding exactly the bytes of ${BEEP_CLIP}, then its PLAY`);
        page.press(Key.M);
        expect(await waitUntil(() => page.fetched.includes(encodeURI(HUM_CLIP))), `${label}: M fetched ${HUM_CLIP} lazily`);
        expect(await waitUntil(() => playedThenLoaded(page, hum)), `${label}: M sent the hum's PLAY first and its LOAD_CLIP with exactly the bytes of ${HUM_CLIP} once it arrived`);
        await page.quit(label, ESCAPE);
    } finally {
        page.dispose();
    }
}

function firstLoadMegabytes(page: Page): number | undefined {
    const totals = page.display.statuses.flatMap(status => [...status.matchAll(/Loading assets: \d+\/\d+ files, [\d.]+\/([\d.]+) MB/g)]);
    return totals.length === 0 ? undefined : Number(totals[totals.length - 1][1]);
}

async function verifyLazyModel(page: Page, label: string, manifest: ProjectAssetManifest): Promise<void> {
    const byPath = new Map(manifest.files.map(file => [file.path, file]));
    const model = manifest.prefabs.find(prefab => prefab.files.some(path => byPath.get(path)?.lazy === true));
    expect(model !== undefined, `${label}: the asset manifest leaves a model out of the first load`);
    if (model === undefined) return;
    const index = demo3dConfigModels().findIndex(entry => entry.prefab?.path === model.path);
    expect(index >= 0, `${label}: the config asset lists ${model.path}`);
    if (index < 0) return;
    const lazyFiles: AssetManifestFile[] = model.files.map(path => byPath.get(path)!).filter(file => file.lazy === true);
    const lazyBytes = lazyFiles.reduce((sum, file) => sum + (file.gzipParts?.reduce((total, part) => total + part, 0) ?? file.size), 0);
    const lazyUrls = lazyFiles.map(file => encodeURI(file.path));
    const lazyFetches = () => page.fetched.filter(url => lazyUrls.some(prefix => url.startsWith(prefix)));

    const firstLoad = firstLoadMegabytes(page);
    expect(firstLoad !== undefined && firstLoad * BYTES_PER_MB < lazyBytes, `${label}: the first load (${firstLoad} MB) leaves out ${model.name} (${(lazyBytes / BYTES_PER_MB).toFixed(1)} MB)`);
    const loading = `Loading ${model.name}... `;
    page.display.watch(loading);
    page.display.watch(", 1 to spawn");
    expect(await waitUntil(() => !page.display.showing(ANY_MODEL_LOADING)), `${label}: the models loaded up front finished downloading before n is pressed`);

    for (let press = 0; press < index; press++) {
        expect(lazyFetches().length === 0, `${label}: ${model.name} not fetched before n selects it (press ${press + 1}/${index})`);
        await sleep(PRESS_INTERVAL_MS);
        page.press(Key.N);
    }
    page.press(Key.Space);
    expect(await waitUntil(() => lazyFetches().length > 0), `${label}: selecting ${model.name} fetched ${lazyFetches().join(", ")}`);
    const spawned = await waitUntil(() => page.display.showing(`Next: ${model.name}  [spawned: 2]`), LAZY_SPAWN_TIMEOUT_MS);
    expect(page.display.shown(loading), `${label}: the HUD showed "${loading}<MB> / <MB> MB" while it downloaded`);
    expect(page.display.shown(", 1 to spawn"), `${label}: the spawn pressed during the download was queued`);
    expect(spawned, `${label}: ${model.name} spawned once its files arrived`);
    expect(await waitUntil(() => !page.display.showing(loading)), `${label}: the download line is gone`);
}

interface Demo3dRun {
    readonly label: string;
    readonly entry: string;
    readonly display: TestDisplay;
    readonly isolated: boolean;
    readonly resize?: () => void;
}

async function verify3d(run: Demo3dRun, manifest: ProjectAssetManifest): Promise<void> {
    const {label, display, isolated} = run;
    const page = new Page(run.entry, "the 3D demo", display, isolated, isolated ? RASTER_WORKERS : undefined);
    try {
        const expected = isolated ? `Raster workers: ${RASTER_WORKERS}` : "Raster workers: none (single-threaded)";
        expect(await waitUntil(() => display.showing(expected)), `${label}: the HUD shows "${expected}"`);
        expect(display.framePainted(), `${label}: frames have the page's size (${display.sizeLabel()})`);
        expect(await waitUntil(() => display.scenePainted()), `${label}: the scene is painted in 24-bit colour`);
        expect(display.statusShown("Loading assets: "), `${label}: preload progress reached the page`);
        expectProjectFilesFetched(page, label, DEMO_3D_DIRECTORY);
        expectShadersFetched(page, label, DEMO_3D_DIRECTORY);
        if (isolated) await verifyLazyModel(page, label, manifest);
        if (run.resize !== undefined) await verifyResize(page, label, run.resize);
        await page.quit(label);
    } finally {
        page.dispose();
    }
}

async function verifyGpuWithoutWebGpu(label: string, entry: string): Promise<void> {
    const display = new PixelFrameDisplay(PIXEL_START);
    const page = new Page(entry, GPU_DEMO_NAME, display, NOT_ISOLATED);
    try {
        const failed = await waitUntil(() => display.errors.length > 0);
        const error = display.errors.join(" | ");
        expect(failed && error.includes(WEBGPU_UNAVAILABLE) && error.includes(PIXELS_FALLBACK_ADVICE),
            `${label}: without navigator.gpu or a canvas the worker fails, telling the page to use ${PIXELS_FALLBACK_ADVICE} (${error})`);
        expect(page.terminated && display.frames === 0, `${label}: the page ended the worker and no frame arrived`);
        expect(page.fetched.length === 0, `${label}: it failed before fetching any asset (${page.fetched.length} fetched)`);
        expect(page.errors.length === 0, `${label}: no uncaught worker errors${page.errors.length > 0 ? ": " + page.errors.join(" | ") : ""}`);
    } finally {
        page.dispose();
    }
}

async function main(): Promise<void> {
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function") {
        log("world worker check: skipped, this runtime has no Web Worker global");
        return;
    }
    if (DIST !== undefined) log(`running the built site in ${DIST}`);
    const manifest = await demo3dManifest();

    const cells2d = new CellFrameDisplay(START.columns, START.rows);
    await verify2d("2D", workerEntry(DEMO_2D_DIRECTORY, "cells"), cells2d, () => cells2d.resize(RESIZED.columns, RESIZED.rows));
    const pixels2d = new PixelFrameDisplay(PIXEL_START);
    await verify2d("2D pixels", workerEntry(DEMO_2D_DIRECTORY, "pixels"), pixels2d, () => pixels2d.resize(PIXEL_RESIZED));

    const cellsSwarm = new CellFrameDisplay(START.columns, START.rows);
    await verifySwarm("Swarm", workerEntry(SWARM_DIRECTORY, "cells"), cellsSwarm, () => cellsSwarm.resize(RESIZED.columns, RESIZED.rows));
    const pixelsSwarm = new PixelFrameDisplay(SWARM_PIXEL_START);
    await verifySwarm("Swarm pixels", workerEntry(SWARM_DIRECTORY, "pixels"), pixelsSwarm, () => pixelsSwarm.resize(PIXEL_RESIZED));

    await verifyAudio("Audio", workerEntry(AUDIO_DIRECTORY, "cells"), new CellFrameDisplay(START.columns, START.rows));

    await verify3d({label: "3D isolated", entry: workerEntry(DEMO_3D_DIRECTORY, "cells"), display: new CellFrameDisplay(START.columns, START.rows), isolated: ISOLATED}, manifest);
    await verify3d({label: "3D not isolated", entry: workerEntry(DEMO_3D_DIRECTORY, "cells"), display: new CellFrameDisplay(START.columns, START.rows), isolated: NOT_ISOLATED}, manifest);
    const pixels3d = new PixelFrameDisplay(PIXEL_START);
    await verify3d({label: "3D pixels isolated", entry: workerEntry(DEMO_3D_DIRECTORY, "pixels"), display: pixels3d, isolated: ISOLATED, resize: () => pixels3d.resize(PIXEL_RESIZED)}, manifest);
    await verify3d({label: "3D pixels not isolated", entry: workerEntry(DEMO_3D_DIRECTORY, "pixels"), display: new PixelFrameDisplay(PIXEL_START), isolated: NOT_ISOLATED}, manifest);
    await verifyGpuWithoutWebGpu("3D gpu", workerEntry(DEMO_3D_DIRECTORY, "gpu"));

    if (failures > 0) {
        console.error(`${failures} world worker failures`);
        process.exit(1);
    }
    log("world worker OK");
    process.exit(0);
}

void main();
