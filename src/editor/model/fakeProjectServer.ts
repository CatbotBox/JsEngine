import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import type {EditorSettings, GameTarget} from "../project/editorSettings";
import {PROJECT_ALLOW_CONTROLS_ROUTE} from "../project/heldControls";
import type {AllowControlsRequest, AllowControlsResult} from "../project/heldControls";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import type {ProjectEntry} from "../project/projectFileSystem";
import type {CollabRoom} from "../project/collabRoom";
import {movedPath, plannedUpdates} from "../project/projectFileMoves";
import type {MoveFilesRequest, MoveFilesResult} from "../project/projectFileMoves";
import {filesUnder, fileUsesIn, mayNameProjectFiles} from "../project/projectFileUses";
import type {ProjectFileContents, ProjectFileUses} from "../project/projectFileUses";
import {IF_MATCH_HEADER, projectFileBytes, projectFileVersionOf, versionOfEntityTag} from "../project/projectFileVersions";
import type {ProjectFileConflictBody, ProjectFileVersion} from "../project/projectFileVersions";
import {EDITOR_SETTINGS_UPDATE_METHOD, isBuildSuccess, PROJECT_API_PREFIX, PROJECT_EDITOR_SETTINGS_ROUTE, PROJECT_EVENT_FILES_CHANGED, PROJECT_FILE_USES_ROUTE, PROJECT_LATEST_BUILD_ROUTE, PROJECT_SHARED_ROUTE} from "../project/projectServerApi";
import type {BuildProjectResult, FilesChangedEvent, FileUsesRequest, ProjectCapabilities, RebuiltEvent} from "../project/projectServerApi";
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
const NOTHING_HELD: AllowControlsResult = {heldOrNull: null};
const CAPABILITIES: ProjectCapabilities = {build: true, pickFolder: false, browse: false, showInFolder: false, openExternally: false};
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
    public readonly allowedControls: string[] = [];
    public editorSettings: EditorSettings = {};
    public knowsProject = true;
    public room: CollabRoom | undefined;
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
        if (route === PROJECT_SHARED_ROUTE) return response(HTTP_OK, {id: FAKE_PROJECT_ID, path: FAKE_PROJECT_NAME, validation: this.validation});
        if (route === `${FAKE_PROJECT_ID}/${PROJECT_ALLOW_CONTROLS_ROUTE}`) {
            this.allowedControls.push((body as AllowControlsRequest).revision);
            return response(HTTP_OK, NOTHING_HELD);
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
        if (route === `${FAKE_PROJECT_ID}/${PROJECT_FILE_USES_ROUTE}`) return response(HTTP_OK, await this.usesOf((body as FileUsesRequest).paths));
        if (route === `${FAKE_PROJECT_ID}/rename`) return response(HTTP_OK, await this.move(body as unknown as MoveFilesRequest));
        if (route === `${FAKE_PROJECT_ID}/${PROJECT_EDITOR_SETTINGS_ROUTE}`) {
            if (init?.method === EDITOR_SETTINGS_UPDATE_METHOD) this.editorSettings = {...this.editorSettings, ...body as EditorSettings};
            return response(HTTP_OK, this.editorSettings);
        }
        return response(HTTP_NOT_FOUND, {error: `no route ${route}`});
    };

    private filesNamingPaths(): ProjectFileContents[] {
        return [...this.files].flatMap(([path, contents]) => mayNameProjectFiles(path) ? [{path, contents}] : []);
    }

    private async usesOf(paths: readonly string[]): Promise<ProjectFileUses> {
        const used = filesUnder(paths, [...this.files.keys()]), found = await fileUsesIn(this.filesNamingPaths(), used);
        return {...found, unsavedEdits: this.room?.unsavedEditsIn(new Set([...used, ...found.dataFiles.map(({path}) => path)])) ?? []};
    }

    private async move(request: MoveFilesRequest): Promise<MoveFilesResult> {
        const planned = await plannedUpdates([...this.files.keys()], this.filesNamingPaths(), request), {moves} = request;
        for (const {path, after} of planned) this.files.set(path, after);
        for (const [path, contents] of [...this.files]) {
            if (movedPath(path, moves) === path) continue;
            this.files.delete(path);
            this.files.set(movedPath(path, moves), contents);
        }
        const updated = planned.map(each => each.updated);
        await this.announce({paths: [...moves.flatMap(({from, to}) => [from, to]), ...updated.map(({path}) => path)], moves});
        return {updated};
    }

    private async announce(change: FilesChangedEvent): Promise<void> {
        await this.room?.changedOnDisk(change.paths, path => this.versionOf(path));
        this.send(PROJECT_EVENT_FILES_CHANGED, change);
    }

    private async versionOf(path: string): Promise<ProjectFileVersion | null> {
        const contents = this.files.get(path);
        return contents === undefined ? null : await projectFileVersionOf(contents);
    }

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
        const currentVersion = await this.versionOf(path);
        if (tag !== undefined && versionOfEntityTag(tag) !== currentVersion) {
            const conflict: ProjectFileConflictBody = {error: `${path} changed`, currentVersion};
            return response(HTTP_CONFLICT, conflict);
        }
        if (method === "DELETE") this.files.delete(path);
        else this.files.set(path, projectFileBytes(init?.body ?? "").slice());
        await this.announce({paths: [path]});
        return response(HTTP_OK, {});
    }
}
