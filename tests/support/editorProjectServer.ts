import {cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {basename, dirname, join, resolve} from "path";
import {errorText} from "../../src/engine/debugging/errorText";
import type {BlueprintViewTestWorld} from "../../src/editor/app/scripts/blueprintViewTestHarness";
import type {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer, ProjectServerOptions} from "../../src/editor/desktop";
import {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";
import type {ProjectWorldSessionOptions} from "../../src/editor/model/projectWorldSession";
import type {ProjectWorker} from "../../src/editor/model/projectWorker";
import type {HttpRequestInit, HttpResponseLike} from "../../src/editor/project/httpFetch";
import {ownerHeaders, ownerRightsOf} from "../../src/editor/project/ownerRights";
import {PROJECT_API_PREFIX, projectApiUrl} from "../../src/editor/project/projectServerApi";
import type {StreamingResponse} from "../../src/editor/project/serverEvents";
import {expect} from "./integrationReport";
import {waitUntil} from "./waiting";

const ROOT = resolve(__dirname, "..", "..");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_REMOVAL_RETRIES = 5;
const SERVER_ORIGIN = "http://localhost";
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(["generated", ".jsengine"]);
const TEST_SUFFIX = ".test.ts";
const MODULE_WORKER: WorkerOptions = {type: "module"};
const PROJECT_ID_SEGMENT = 0;
const ERROR_LINE_START = "error: ";
const JSON_HEADERS = {"Content-Type": "application/json"};

export interface ProjectFolderOptions {
    readonly prefix: string;
    readonly label: string;
    readonly fill: (folder: string) => void;
}

export type ServerFetch = (url: string, init?: HttpRequestInit) => Promise<Response & HttpResponseLike & StreamingResponse>;

export function serverFetch(server: ProjectServer): ServerFetch {
    return async (url, init) => await server.handle(new Request(new URL(url, SERVER_ORIGIN), init as RequestInit)) as Response & HttpResponseLike & StreamingResponse;
}

export async function postJson<T>(server: ProjectServer, route: string, body: unknown): Promise<T> {
    const response = await serverFetch(server)(projectApiUrl(route), {method: "POST", body: JSON.stringify(body), headers: {...JSON_HEADERS, ...ownerHeaders(ownerRightsOf(server.ownerKey.value))}});
    const parsed = await response.json() as T & {error?: string};
    if (!response.ok) throw new Error(`${route}: ${parsed.error ?? response.status}`);
    return parsed;
}

export class BundleWorkers {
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

export function noCanvas(): OffscreenCanvas {
    throw new Error("this project world needs no canvas");
}

export class ServedProjectSession {
    public readonly lines: string[] = [];
    public readonly workers: BundleWorkers;
    public readonly session: ProjectWorldSession;

    public constructor(server: ProjectServer, folder: string, backend: ProjectWorldSessionOptions["backend"], private readonly project: EditorAppProject) {
        this.workers = new BundleWorkers(server);
        this.session = project.session = new ProjectWorldSession({
            projectPath: folder,
            backend,
            createCanvas: noCanvas,
            fetch: serverFetch(server),
            ownerRights: ownerRightsOf(server.ownerKey.value),
            spawnWorker: url => this.workers.spawn(url),
            report: (level, text) => void this.lines.push(`${level}: ${text}`),
            onEvent: event => project.receive(event),
            onWorldChanged: (change, remap) => project.worldChanged(change, remap),
        });
    }

    public problems(): string[] {
        const consoleErrors = this.project.console.log.entries.filter(entry => entry.level === "error").map(entry => entry.text);
        return [...this.lines.filter(line => line.startsWith(ERROR_LINE_START)), ...consoleErrors, ...this.workers.errors];
    }
}

export function appWaitsFor(app: BlueprintViewTestWorld, condition: () => boolean, timeoutMs: number): Promise<boolean> {
    return waitUntil(condition, timeoutMs, {step: () => app.settle()});
}

export async function messageOf(work: Promise<unknown>): Promise<string> {
    try {
        await work;
        return "";
    } catch (error) {
        return errorText(error);
    }
}

export function stackOf(error: unknown): string {
    return error instanceof Error ? error.stack ?? error.message : String(error);
}

export function writeProjectFiles(folder: string, files: Readonly<Record<string, string>>): void {
    for (const [path, text] of Object.entries(files)) {
        const target = join(folder, path);
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, text);
    }
}

export function copyProjectSources(sourceProject: string, folder: string): void {
    cpSync(sourceProject, folder, {recursive: true, filter: source => !SKIPPED_FOLDERS.has(basename(source)) && !source.endsWith(TEST_SUFFIX)});
}

export function createBuildingProjectServer(options: Pick<ProjectServerOptions, "startToolchainServer" | "nestedProjectOrNone"> = {}): ProjectServer {
    return createProjectServer({repoRoot: ROOT, bun: {path: process.execPath}, browse: false, ...options});
}

export async function withProjectFolder({prefix, label, fill}: ProjectFolderOptions, verify: (folder: string) => Promise<void>): Promise<void> {
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, prefix));
    try {
        fill(folder);
        await verify(folder);
    } catch (error) {
        expect(false, `${label}: ${stackOf(error)}`);
    } finally {
        rmSync(folder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
}

export async function withServedProject(options: ProjectFolderOptions, server: ProjectServer, verify: (server: ProjectServer, folder: string) => Promise<void>): Promise<void> {
    try {
        await withProjectFolder(options, folder => verify(server, folder));
    } finally {
        server.close();
    }
}
