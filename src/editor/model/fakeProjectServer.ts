import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import type {EditorSettings, GameTarget} from "../project/editorSettings";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import type {ProjectEntry} from "../project/projectFileSystem";
import {IF_MATCH_HEADER, projectFileBytes, projectFileVersionOf, versionOfEntityTag} from "../project/projectFileVersions";
import type {ProjectFileConflictBody} from "../project/projectFileVersions";
import {EDITOR_SETTINGS_UPDATE_METHOD, isBuildSuccess, PROJECT_API_PREFIX, PROJECT_EDITOR_SETTINGS_ROUTE, PROJECT_EVENT_FILES_CHANGED, PROJECT_LATEST_BUILD_ROUTE} from "../project/projectServerApi";
import type {BuildProjectResult, ProjectCapabilities, RebuiltEvent} from "../project/projectServerApi";
import type {StreamingResponse, StreamReaderLike} from "../project/serverEvents";
import {projectWorldTarget} from "./projectWorldTargets";

export const FAKE_PROJECT_ID = "p1";
export const FAKE_PROJECT_NAME = "Demo";
export const FAKE_PROJECT_WORLD_TARGET: GameTarget = projectWorldTarget("pixels");

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const FILE_ROUTE_PREFIX = `${FAKE_PROJECT_ID}/file/`;
const PATH_SEPARATOR = "/";
const NO_MTIME_MS = 0;
const FIRST_VERSION = 1;
const CAPABILITIES: ProjectCapabilities = {build: true, pickFolder: false, browse: false, showInFolder: false};
const VALID: ProjectManifestValidation = {ok: true, manifest: {name: FAKE_PROJECT_NAME}};

interface ReadResult {
    readonly done: boolean;
    readonly value?: Uint8Array;
}

export function fakeWorkerUrl(version: number): string {
    return `${PROJECT_API_PREFIX}${FAKE_PROJECT_ID}/worker.js?v=${version}`;
}

export function rebuiltEvent(workerUrl: string, gameTarget: GameTarget = FAKE_PROJECT_WORLD_TARGET): RebuiltEvent {
    return {workerUrl, gameTarget, warnings: []};
}

class EventStreamBody {
    private readonly chunks: Uint8Array[] = [];
    private waiting: ((result: ReadResult) => void) | undefined;
    public closed = false;

    public push(text: string): void {
        const chunk = new TextEncoder().encode(text);
        const waiting = this.waiting;
        this.waiting = undefined;
        if (waiting !== undefined) waiting({done: false, value: chunk});
        else this.chunks.push(chunk);
    }

    public close(): void {
        this.closed = true;
        this.waiting?.({done: true});
        this.waiting = undefined;
    }

    public getReader(): StreamReaderLike {
        return {
            read: () => {
                const chunk = this.chunks.shift();
                if (chunk !== undefined) return Promise.resolve({done: false, value: chunk});
                if (this.closed) return Promise.resolve({done: true});
                return new Promise<ReadResult>(resolve => this.waiting = resolve);
            },
        };
    }
}

type FakeResponse = HttpResponseLike & StreamingResponse;

function response(status: number, value: unknown, body: EventStreamBody | null = null): FakeResponse {
    const text = JSON.stringify(value);
    return {ok: status === HTTP_OK, status, body, text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer};
}

function bytesResponse(contents: Uint8Array): FakeResponse {
    return {ok: true, status: HTTP_OK, body: null, text: async () => new TextDecoder().decode(contents), arrayBuffer: async () => contents.slice().buffer as ArrayBuffer};
}

export class FakeProjectServer {
    public reachable = true;
    public capabilities = CAPABILITIES;
    public validation: ProjectManifestValidation = VALID;
    public buildResult: BuildProjectResult = {workerUrl: fakeWorkerUrl(FIRST_VERSION), gameTarget: FAKE_PROJECT_WORLD_TARGET, warnings: []};
    public readonly builtTargets: unknown[] = [];
    public editorSettings: EditorSettings = {};
    public knowsProject = true;
    public readonly files = new Map<string, Uint8Array>();
    private readonly streams: EventStreamBody[] = [];
    private latestBuild: BuildProjectResult | undefined;

    public get openStreams(): number {
        return this.streams.filter(stream => !stream.closed).length;
    }

    public readonly fetch = async (url: string, init?: HttpRequestInit & {readonly signal?: AbortSignal}): Promise<FakeResponse> => {
        if (!this.reachable) throw new TypeError("connection refused");
        const route = url.slice(PROJECT_API_PREFIX.length);
        if (!this.knowsProject && route.startsWith(`${FAKE_PROJECT_ID}/`)) return response(HTTP_NOT_FOUND, {error: "unknown project"});
        if (route.startsWith(FILE_ROUTE_PREFIX)) return await this.fileRoute(route.slice(FILE_ROUTE_PREFIX.length).split(PATH_SEPARATOR).map(decodeURIComponent).join(PATH_SEPARATOR), init);
        const body = typeof init?.body === "string" ? JSON.parse(init.body) as {readonly path?: string, readonly gameTarget?: unknown} : {};
        if (route === "capabilities") return response(HTTP_OK, this.capabilities);
        if (route === "open") {
            this.knowsProject = true;
            return response(HTTP_OK, {id: FAKE_PROJECT_ID, path: `/repo/${body.path}`, validation: this.validation});
        }
        if (route === `${FAKE_PROJECT_ID}/build`) {
            this.builtTargets.push(body.gameTarget);
            if (isBuildSuccess(this.buildResult)) this.latestBuild = this.buildResult;
            return response(HTTP_OK, this.buildResult);
        }
        if (route === `${FAKE_PROJECT_ID}/${PROJECT_LATEST_BUILD_ROUTE}` && this.latestBuild !== undefined) return response(HTTP_OK, this.latestBuild);
        if (route === `${FAKE_PROJECT_ID}/events`) {
            const stream = new EventStreamBody();
            init?.signal?.addEventListener("abort", () => stream.close());
            this.streams.push(stream);
            return response(HTTP_OK, null, stream);
        }
        if (route === `${FAKE_PROJECT_ID}/files`) return response(HTTP_OK, [...this.files].map(([path, contents]): ProjectEntry => ({path, kind: "file", size: contents.length, mtimeMs: NO_MTIME_MS})));
        if (route === `${FAKE_PROJECT_ID}/${PROJECT_EDITOR_SETTINGS_ROUTE}`) {
            if (init?.method === EDITOR_SETTINGS_UPDATE_METHOD) this.editorSettings = {...this.editorSettings, ...body as EditorSettings};
            return response(HTTP_OK, this.editorSettings);
        }
        return response(HTTP_NOT_FOUND, {error: `no route ${route}`});
    };

    public stop(): void {
        this.reachable = false;
        for (const stream of this.streams) stream.close();
    }

    public startAgain(): void {
        this.reachable = true;
        this.knowsProject = false;
        this.latestBuild = undefined;
    }

    public send(eventName: string, data: unknown): void {
        for (const stream of this.streams) if (!stream.closed) stream.push(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    }

    public text(path: string): string | undefined {
        const contents = this.files.get(path);
        return contents === undefined ? undefined : new TextDecoder().decode(contents);
    }

    private async fileRoute(path: string, init: HttpRequestInit | undefined): Promise<FakeResponse> {
        const method = init?.method ?? "GET";
        const current = this.files.get(path);
        if (method === "GET") return current === undefined ? response(HTTP_NOT_FOUND, {error: `no file ${path}`}) : bytesResponse(current);
        const tag = init?.headers?.[IF_MATCH_HEADER];
        const currentVersion = current === undefined ? null : await projectFileVersionOf(current);
        if (tag !== undefined && versionOfEntityTag(tag) !== currentVersion) {
            const conflict: ProjectFileConflictBody = {error: `${path} changed`, currentVersion};
            return response(HTTP_CONFLICT, conflict);
        }
        if (method === "DELETE") this.files.delete(path);
        else this.files.set(path, projectFileBytes(init?.body ?? "").slice());
        this.send(PROJECT_EVENT_FILES_CHANGED, {paths: [path]});
        return response(HTTP_OK, {});
    }
}
