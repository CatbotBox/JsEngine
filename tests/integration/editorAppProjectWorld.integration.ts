import {appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync} from "fs";
import {basename, join, resolve} from "path";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer} from "../../src/editor/desktop";
import type {HttpRequestInit, HttpResponseLike} from "../../src/editor/project/httpProjectFileSystem";
import {PROJECT_API_PREFIX} from "../../src/editor/project/projectServerApi";
import type {StreamingResponse} from "../../src/editor/project/serverEvents";
import type {ProjectWorker} from "../../src/editor/model/projectWorker";
import {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const SERVER_ORIGIN = "http://localhost";
const SOURCE_PROJECT = join(ROOT, "demo", "widgets");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "editorAppProjectWorld-";
const FIXTURE_REMOVAL_RETRIES = 5;
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(["generated", ".jsengine"]);
const TEST_SUFFIX = ".test.ts";
const EDITED_SCRIPT = join("scripts", "galleryConsole.ts");
const LOAD_TIMEOUT_MS = 180_000;
const RELOAD_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 20;
const LOADED_LINE = /^info: Loaded (.+): (\d+) entities$/;
const RELOADED_LINE = /^info: Reloaded the game code \((\d+) entities carried over\)$/;
const ENTITY_COUNT_GROUP = 2;
const CARRIED_COUNT_GROUP = 1;
const MODULE_WORKER: WorkerOptions = {type: "module"};
const PROJECT_ID_SEGMENT = 0;
const PROJECT_WORLD_BACKEND = "pixels";
const VIEW_WIDTH_PX = 64;
const VIEW_HEIGHT_PX = 48;
const SHOWN_FRAMES = 6;
const FRAME_TIMEOUT_MS = 30_000;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

async function waitUntil(condition: () => boolean, timeoutMs: number): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

function serverFetch(server: ProjectServer) {
    return async (url: string, init?: HttpRequestInit) => await server.handle(new Request(new URL(url, SERVER_ORIGIN), init as RequestInit)) as unknown as HttpResponseLike & StreamingResponse;
}

function copyProject(folder: string): void {
    cpSync(SOURCE_PROJECT, folder, {
        recursive: true,
        filter: source => !SKIPPED_FOLDERS.has(basename(source)) && !source.endsWith(TEST_SUFFIX),
    });
}

class BundleWorkers {
    public readonly spawned: Worker[] = [];
    public readonly errors: string[] = [];

    public constructor(private readonly server: ProjectServer) {
    }

    public spawn(url: string): ProjectWorker {
        const id = decodeURIComponent(url.slice(PROJECT_API_PREFIX.length).split("/")[PROJECT_ID_SEGMENT]);
        const bundlePath = this.server.bundlePathOf(id);
        if (bundlePath === undefined) throw new Error(`the project server has no bundle for ${url}`);
        const worker = new Worker(bundlePath, MODULE_WORKER);
        worker.addEventListener("error", event => this.errors.push(event.message));
        this.spawned.push(worker);
        return worker as unknown as ProjectWorker;
    }
}

function noCanvas(): OffscreenCanvas {
    throw new Error(`a ${PROJECT_WORLD_BACKEND} project world needs no canvas`);
}

function isViewSizedFrame(frame: unknown): boolean {
    const size = frame as {readonly widthPx?: unknown, readonly heightPx?: unknown} | undefined;
    return size?.widthPx === VIEW_WIDTH_PX && size?.heightPx === VIEW_HEIGHT_PX;
}

async function showsFramesOfTheViewSize(session: ProjectWorldSession): Promise<boolean> {
    const frames = session.frames;
    frames.show(VIEW_WIDTH_PX, VIEW_HEIGHT_PX);
    const sized = await waitUntil(() => {
        frames.frameShown();
        return isViewSizedFrame(frames.frame);
    }, FRAME_TIMEOUT_MS);
    if (!sized) return false;
    const firstSized = frames.frameNumber;
    return await waitUntil(() => {
        frames.frameShown();
        return frames.frameNumber >= firstSized + SHOWN_FRAMES;
    }, FRAME_TIMEOUT_MS);
}

function matchOf(lines: readonly string[], pattern: RegExp): RegExpExecArray | undefined {
    for (const line of lines) {
        const match = pattern.exec(line);
        if (match !== null) return match;
    }
    return undefined;
}

async function verifyProjectWorld(server: ProjectServer, folder: string): Promise<void> {
    const lines: string[] = [];
    const workers = new BundleWorkers(server);
    const session = new ProjectWorldSession({
        projectPath: folder,
        backend: PROJECT_WORLD_BACKEND,
        createCanvas: noCanvas,
        fetch: serverFetch(server),
        spawnWorker: url => workers.spawn(url),
        report: (level, text) => lines.push(`${level}: ${text}`),
    });
    try {
        await session.open();
        const loaded = await waitUntil(() => matchOf(lines, LOADED_LINE) !== undefined, LOAD_TIMEOUT_MS);
        const entityCount = Number(matchOf(lines, LOADED_LINE)?.[ENTITY_COUNT_GROUP] ?? 0);
        expect(loaded && entityCount > 0, `the session builds the widgets gallery, starts its editor worker and reports its entities (${entityCount}; ${JSON.stringify(lines)})`);
        expect(workers.spawned.length === 1, `one editor worker runs the project (${workers.spawned.length})`);
        if (!loaded) return;
        const drawing = await showsFramesOfTheViewSize(session);
        expect(drawing, `the world renders frames at the size the view asks for and keeps drawing while they are acknowledged (${session.frames.frameNumber} frames)`);
        appendFileSync(join(folder, EDITED_SCRIPT), "\n");
        const reloaded = await waitUntil(() => matchOf(lines, RELOADED_LINE) !== undefined, RELOAD_TIMEOUT_MS);
        const carried = Number(matchOf(lines, RELOADED_LINE)?.[CARRIED_COUNT_GROUP] ?? 0);
        expect(reloaded && carried === entityCount, `editing ${EDITED_SCRIPT} rebuilds the project and the session hot-reloads it into a new worker, carrying every entity over (${carried} of ${entityCount}; ${JSON.stringify(lines)})`);
        expect(workers.spawned.length === 2, `the reload started a second editor worker (${workers.spawned.length})`);
        const errorLines = lines.filter(line => line.startsWith("error: "));
        expect(errorLines.length === 0 && workers.errors.length === 0, `no error lines and no worker errors (${JSON.stringify([...errorLines, ...workers.errors])})`);
    } finally {
        session.dispose();
    }
}

async function main(): Promise<void> {
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function") {
        log("editor app project world check: skipped, this runtime has no Web Worker global");
        return;
    }
    if (process.argv.includes(DIST_FLAG)) {
        log("editor app project world check: skipped, a built site holds no project bundles");
        return;
    }
    if (process.versions.bun === undefined) {
        log("editor app project world check: skipped, building project workers needs bun");
        return;
    }
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    copyProject(folder);
    const server = createProjectServer({repoRoot: ROOT, bun: {path: process.execPath}, browse: false});
    try {
        await verifyProjectWorld(server, folder);
    } catch (error) {
        expect(false, `editor app project world: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    } finally {
        server.close();
        rmSync(folder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
    if (failures > 0) {
        console.error(`${failures} editor app project world failures`);
        process.exit(1);
    }
    log("editor app project world OK");
    process.exit(0);
}

void main();
