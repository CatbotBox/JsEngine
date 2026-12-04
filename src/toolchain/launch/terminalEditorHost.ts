import {createProjectServer, LOOPBACK_HOSTNAMES, locateBun} from "../../editor/desktop";
import type {ProjectServer} from "../../editor/desktop";
import {fetchedBundleWorkers} from "../../editor/model/fetchedBundleWorkers";
import type {ScriptWorkerSpawner} from "../../editor/model/fetchedBundleWorkers";
import type {ProjectWorker, ProjectWorkerFactory} from "../../editor/model/projectWorker";
import type {ProjectWorldHost} from "../../editor/model/projectWorldSession";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "../../editor/project/httpFetch";
import {PROJECT_API_PREFIX} from "../../editor/project/projectServerApi";
import type {StreamingFetch, StreamingResponse} from "../../editor/project/serverEvents";
import {REPO_ROOT} from "../repoPaths";

export type InProcessProjectServer = Pick<ProjectServer, "handle" | "bundlePathOf">;

export type BundleWorkerSpawner = (bundlePath: string) => ProjectWorker;

export const IN_PROCESS_ORIGIN = "http://localhost";
export const TERMINAL_HAS_NO_CANVAS = "the terminal host draws project worlds as cells and has no canvas for a gpu world";

const ROUTE_SEPARATOR = "/";
const PROJECT_ID_SEGMENT = 0;
const MODULE_WORKER: WorkerOptions = {type: "module"};
const NO_FOLDER_BROWSER = false;

export function createTerminalProjectServer(): ProjectServer {
    return createProjectServer({repoRoot: REPO_ROOT, bun: locateBun(), browse: NO_FOLDER_BROWSER, allowedHostnames: LOOPBACK_HOSTNAMES});
}

export function projectServerFetch(server: InProcessProjectServer): HttpFetch & StreamingFetch {
    return async (url: string, init?: HttpRequestInit) => {
        const response = await server.handle(new Request(new URL(url, IN_PROCESS_ORIGIN), init as RequestInit));
        return response as HttpResponseLike & StreamingResponse;
    };
}

export function projectIdOfWorkerUrl(url: string): string | undefined {
    const path = new URL(url, IN_PROCESS_ORIGIN).pathname;
    if (!path.startsWith(PROJECT_API_PREFIX)) return undefined;
    const id = path.slice(PROJECT_API_PREFIX.length).split(ROUTE_SEPARATOR)[PROJECT_ID_SEGMENT];
    return id.length === 0 ? undefined : decodeURIComponent(id);
}

function bunModuleWorker(bundlePath: string): ProjectWorker {
    return new Worker(bundlePath, MODULE_WORKER) as unknown as ProjectWorker;
}

export function remoteProjectServerFetch(serverOrigin: string): HttpFetch & StreamingFetch {
    return async (url: string, init?: HttpRequestInit) => {
        const response = await fetch(new URL(url, serverOrigin), init as RequestInit);
        return response as HttpResponseLike & StreamingResponse;
    };
}

export function remoteProjectWorldHost(serverOrigin: string, spawnScript: ScriptWorkerSpawner = bunModuleWorker): ProjectWorldHost {
    const fetch = remoteProjectServerFetch(serverOrigin);
    return {fetch, spawnWorker: fetchedBundleWorkers(fetch, spawnScript), createCanvas: noCanvas, serverOrigin: new URL(serverOrigin).origin};
}

export function projectBundleWorkers(server: InProcessProjectServer, spawnBundle: BundleWorkerSpawner = bunModuleWorker): ProjectWorkerFactory {
    return url => {
        const id = projectIdOfWorkerUrl(url);
        const bundlePath = id === undefined ? undefined : server.bundlePathOf(id);
        if (bundlePath === undefined) throw new Error(`the project server has built no editor worker for ${url}`);
        return spawnBundle(bundlePath);
    };
}

function noCanvas(): OffscreenCanvas {
    throw new Error(TERMINAL_HAS_NO_CANVAS);
}

export function terminalProjectWorldHost(server: InProcessProjectServer, spawnBundle: BundleWorkerSpawner = bunModuleWorker): ProjectWorldHost {
    return {fetch: projectServerFetch(server), spawnWorker: projectBundleWorkers(server, spawnBundle), createCanvas: noCanvas};
}
