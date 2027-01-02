import type {ProjectEntry, ProjectFileChange, ProjectFileSystem} from "./projectFileSystem";
import {changedPathsBetween} from "./projectListingChanges";
import {requireProjectRelativePath} from "../../engine/project/projectPaths";
import type {MoveFilesRequest, MoveFilesResult} from "./projectFileMoves";
import type {ProjectFileUses} from "./projectFileUses";
import {
    isFilesChangedEvent,
    PROJECT_EVENT_FILES_CHANGED,
    PROJECT_FILE_USES_ROUTE,
    PROJECT_OPEN_EXTERNALLY_ROUTE,
    PROJECT_SHOW_IN_FOLDER_ROUTE,
    projectApiError,
    projectApiFailureOf,
    projectApiUrl,
    projectFileRoute,
} from "./projectServerApi";
import type {FileUsesRequest, MakeDirectoryRequest, OpenExternallyRequest, ShowInFolderRequest} from "./projectServerApi";
import {responseFailure} from "./httpFetch";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "./httpFetch";
import {NO_OWNER_RIGHTS, ownerHeaders} from "./ownerRights";
import type {OwnerRights} from "./ownerRights";
import {entityTagOf, IF_MATCH_HEADER, isProjectFileConflictBody, ProjectFileConflictError} from "./projectFileVersions";
import type {ProjectFileVersion} from "./projectFileVersions";
import {errorText} from "../../engine/debugging/errorText";

export interface ProjectEventSource {
    on(eventName: string, listener: (data: unknown) => void): () => void;
}

export interface HttpProjectFileSystemOptions {
    readonly projectId: string;
    readonly rootLabel: string;
    readonly fetch: HttpFetch;
    readonly events: ProjectEventSource;
    readonly showInFolder?: boolean;
    readonly openExternally?: boolean;
    readonly ownerRights?: OwnerRights;
}

interface AnnouncedChange {
    readonly stop: () => void;
    readonly within: (limitMs: number) => Promise<void>;
}

export const NO_ANSWER = "the project server does not answer";

const PROJECT_ROOT_PATH = "";
const ANNOUNCEMENT_LIMIT_MS = 3_000;
const JSON_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/json"};
const BINARY_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/octet-stream"};
const NO_STORE: RequestCache = "no-store";
const HTTP_CONFLICT = 409;
const NO_PATHS: readonly string[] = [];

function parsedOrUndefined(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

export class HttpProjectFileSystem implements ProjectFileSystem {
    public readonly rootLabel: string;
    private readonly fetch: HttpFetch;
    private readonly events: ProjectEventSource;
    private readonly base: string;
    private readonly ownerRights: OwnerRights;
    public readonly showInFolder?: (path: string) => Promise<void>;
    public readonly openExternally?: (path: string) => Promise<void>;
    private listed: readonly ProjectEntry[] | undefined;

    public constructor(options: HttpProjectFileSystemOptions) {
        this.rootLabel = options.rootLabel;
        this.fetch = options.fetch;
        this.events = options.events;
        this.ownerRights = options.ownerRights ?? NO_OWNER_RIGHTS;
        this.base = projectApiUrl(`${encodeURIComponent(options.projectId)}/`);
        if (options.showInFolder === true) this.showInFolder = path => this.requestShowInFolder(path);
        if (options.openExternally === true) this.openExternally = path => this.requestOpenExternally(path);
    }

    public async list(): Promise<readonly ProjectEntry[]> {
        const response = await this.request("list the project files", "files", {cache: NO_STORE});
        return this.listed = JSON.parse(await response.text()) as ProjectEntry[];
    }

    public async changedSinceListed(): Promise<readonly string[]> {
        const before = this.listed;
        return before === undefined ? NO_PATHS : changedPathsBetween(before, await this.list());
    }

    public async read(path: string): Promise<Uint8Array> {
        const response = await this.request(`read ${path}`, this.fileRoute(path), {cache: NO_STORE});
        return new Uint8Array(await response.arrayBuffer());
    }

    public async readText(path: string): Promise<string> {
        return new TextDecoder("utf-8", {ignoreBOM: true}).decode(await this.read(path));
    }

    public async write(path: string, contents: Uint8Array | string, expectedVersion?: ProjectFileVersion): Promise<void> {
        const version: Readonly<Record<string, string>> = expectedVersion === undefined ? {} : {[IF_MATCH_HEADER]: entityTagOf(expectedVersion)};
        const headers = {...BINARY_HEADERS, ...version, ...ownerHeaders(this.ownerRights)};
        const response = await this.answerTo(`write ${path}`, this.fileRoute(path), {method: "PUT", body: contents, headers});
        if (response.ok) return;
        const text = await response.text().catch(() => "");
        const body = parsedOrUndefined(text);
        if (response.status === HTTP_CONFLICT && isProjectFileConflictBody(body)) throw new ProjectFileConflictError(path, body.currentVersion);
        const failure = projectApiFailureOf(text, response.status);
        throw projectApiError(`Could not write ${path}: ${failure.message}`, failure);
    }

    public async remove(path: string): Promise<void> {
        await this.request(`remove ${path}`, this.fileRoute(path), {method: "DELETE"});
    }

    public async move(request: MoveFilesRequest): Promise<MoveFilesResult> {
        const moves = request.moves.map(({from, to}) => ({from: requireProjectRelativePath(from), to: requireProjectRelativePath(to)}));
        const body: MoveFilesRequest = {...request, moves}, announced = this.changeAnnounced(moves.map(({to}) => to));
        try {
            const response = await this.request(`rename ${moves.map(({from}) => from).join(", ")}`, "rename", this.ownerPost(body));
            const result = JSON.parse(await response.text()) as MoveFilesResult;
            if (result.updated.length > 0) await announced.within(ANNOUNCEMENT_LIMIT_MS);
            return result;
        } finally {
            announced.stop();
        }
    }

    public async makeDirectory(path: string): Promise<void> {
        const body: MakeDirectoryRequest = {path: requireProjectRelativePath(path)};
        await this.request(`create the folder ${path}`, "mkdir", {method: "POST", body: JSON.stringify(body), headers: JSON_HEADERS});
    }

    public async usesOf(paths: readonly string[]): Promise<ProjectFileUses> {
        const body: FileUsesRequest = {paths: paths.map(requireProjectRelativePath)};
        const response = await this.request(`look for what uses ${paths.join(", ")}`, PROJECT_FILE_USES_ROUTE, {method: "POST", body: JSON.stringify(body), headers: JSON_HEADERS});
        return JSON.parse(await response.text()) as ProjectFileUses;
    }

    private async requestOpenExternally(path: string): Promise<void> {
        const body: OpenExternallyRequest = {path: requireProjectRelativePath(path)};
        await this.request(`open ${path} in an external editor`, PROJECT_OPEN_EXTERNALLY_ROUTE, this.ownerPost(body));
    }

    private async requestShowInFolder(path: string): Promise<void> {
        const body: ShowInFolderRequest = {path: path === PROJECT_ROOT_PATH ? PROJECT_ROOT_PATH : requireProjectRelativePath(path)};
        await this.request(`show ${path === PROJECT_ROOT_PATH ? "the project folder" : path} in its folder`, PROJECT_SHOW_IN_FOLDER_ROUTE, this.ownerPost(body));
    }

    private ownerPost(body: unknown): HttpRequestInit {
        return {method: "POST", body: JSON.stringify(body), headers: {...JSON_HEADERS, ...ownerHeaders(this.ownerRights)}};
    }

    private changeAnnounced(paths: readonly string[]): AnnouncedChange {
        const awaited = new Set(paths);
        let resolve: () => void = () => undefined;
        const seen = new Promise<void>(done => resolve = done);
        const stop = this.onChange(change => {
            for (const path of change.paths) awaited.delete(path);
            if (awaited.size === 0) resolve();
        });
        return {
            stop,
            within: async limitMs => {
                const timer = setTimeout(resolve, limitMs);
                await seen;
                clearTimeout(timer);
            },
        };
    }

    public onChange(listener: (change: ProjectFileChange) => void): () => void {
        return this.events.on(PROJECT_EVENT_FILES_CHANGED, data => {
            if (isFilesChangedEvent(data)) listener({paths: data.paths, moves: data.moves});
        });
    }

    private fileRoute(path: string): string {
        return `file/${projectFileRoute(requireProjectRelativePath(path))}`;
    }

    private answerTo(what: string, route: string, init: HttpRequestInit): Promise<HttpResponseLike> {
        return this.fetch(this.base + route, init).catch((error: unknown): never => {
            throw new Error(`Could not ${what}: ${NO_ANSWER} (${errorText(error)})`);
        });
    }

    private async request(what: string, route: string, init: HttpRequestInit): Promise<HttpResponseLike> {
        const response = await this.answerTo(what, route, init);
        if (!response.ok) {
            const failure = await responseFailure(response);
            throw projectApiError(`Could not ${what}: ${failure.message}`, failure);
        }
        return response;
    }
}
