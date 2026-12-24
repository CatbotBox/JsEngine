import {createProjectServer, keptOthersWrites, LOOPBACK_HOSTNAMES, locateBun} from "../../editor/desktop";
import type {OthersWrites, ProjectServer} from "../../editor/desktop";
import {fetchedBundleWorkers} from "../../editor/model/fetchedBundleWorkers";
import type {ScriptWorkerSpawner} from "../../editor/model/fetchedBundleWorkers";
import type {ProjectWorker, ProjectWorkerFactory} from "../../editor/model/projectWorker";
import type {ProjectWorldHost} from "../../editor/model/projectWorldSession";
import type {WebSocketConstructor, WebSocketLike} from "../../engine/network";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "../../editor/project/httpFetch";
import {ownerRightsOf} from "../../editor/project/ownerRights";
import {PROJECT_API_PREFIX} from "../../editor/project/projectServerApi";
import type {StreamingFetch, StreamingResponse} from "../../editor/project/serverEvents";
import {REPO_ROOT} from "../repoPaths";
import type {PinnedTls} from "./pinnedServerTls";

export interface InProcessProjectServer extends Pick<ProjectServer, "handle" | "bundlePathOf"> {
    readonly ownerKey: Pick<ProjectServer["ownerKey"], "value">;
}

export interface TerminalProjectServerOptions {
    readonly nestedProjectOrNone?: string;
    readonly othersWrites?: OthersWrites;
}

interface PinnedWebSocketOptions {
    readonly tls: PinnedTls;
}

export type BundleWorkerSpawner = (bundlePath: string) => ProjectWorker;

export const IN_PROCESS_ORIGIN = "http://localhost";
export const TERMINAL_HAS_NO_CANVAS = "the terminal host draws project worlds as cells and has no canvas for a gpu world";

const ROUTE_SEPARATOR = "/";
const PROJECT_ID_SEGMENT = 0;
const MODULE_WORKER: WorkerOptions = {type: "module"};
const WITH_FOLDER_LISTING = true;

export function createTerminalProjectServer(options: TerminalProjectServerOptions = {}): ProjectServer {
    const {nestedProjectOrNone, othersWrites = keptOthersWrites()} = options;
    return createProjectServer({repoRoot: REPO_ROOT, bun: locateBun(), browse: WITH_FOLDER_LISTING, allowedHostnames: LOOPBACK_HOSTNAMES, nestedProjectOrNone, othersWrites});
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

export function remoteProjectServerFetch(serverOrigin: string, tlsOrNone?: PinnedTls): HttpFetch & StreamingFetch {
    return async (url: string, init?: HttpRequestInit) => {
        const pinned = tlsOrNone === undefined ? init : {...init, tls: tlsOrNone};
        const response = await fetch(new URL(url, serverOrigin), pinned as RequestInit);
        return response as HttpResponseLike & StreamingResponse;
    };
}

export function pinnedWebSocket(tls: PinnedTls): WebSocketConstructor {
    const native = WebSocket as unknown as new (url: string, options: PinnedWebSocketOptions) => WebSocketLike;
    function opened(url: string): WebSocketLike {
        return new native(url, {tls});
    }
    return opened as unknown as WebSocketConstructor;
}

export function remoteProjectWorldHost(serverOrigin: string, tlsOrNone?: PinnedTls, spawnScript: ScriptWorkerSpawner = bunModuleWorker): ProjectWorldHost {
    const fetch = remoteProjectServerFetch(serverOrigin, tlsOrNone);
    const host: ProjectWorldHost = {fetch, spawnWorker: fetchedBundleWorkers(fetch, spawnScript), createCanvas: noCanvas, serverOrigin: new URL(serverOrigin).origin};
    return tlsOrNone === undefined ? host : {...host, webSocketOrNone: pinnedWebSocket(tlsOrNone)};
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
    return {fetch: projectServerFetch(server), spawnWorker: projectBundleWorkers(server, spawnBundle), createCanvas: noCanvas, ownerRights: ownerRightsOf(server.ownerKey.value)};
}
