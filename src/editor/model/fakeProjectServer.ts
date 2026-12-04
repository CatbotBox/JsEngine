import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import type {EditorSettings, GameTarget} from "../project/editorSettings";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import {EDITOR_SETTINGS_UPDATE_METHOD, PROJECT_API_PREFIX, PROJECT_EDITOR_SETTINGS_ROUTE} from "../project/projectServerApi";
import type {BuildProjectResult, RebuiltEvent} from "../project/projectServerApi";
import type {StreamingResponse, StreamReaderLike} from "../project/serverEvents";
import {projectWorldTarget} from "./projectWorldTargets";

export const FAKE_PROJECT_ID = "p1";
export const FAKE_PROJECT_NAME = "Demo";
export const FAKE_PROJECT_WORLD_TARGET: GameTarget = projectWorldTarget("pixels");

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const FIRST_VERSION = 1;
const CAPABILITIES = {build: true, pickFolder: false, browse: false, showInFolder: false};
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

export class FakeProjectServer {
    public reachable = true;
    public validation: ProjectManifestValidation = VALID;
    public buildResult: BuildProjectResult = {workerUrl: fakeWorkerUrl(FIRST_VERSION), gameTarget: FAKE_PROJECT_WORLD_TARGET, warnings: []};
    public readonly builtTargets: unknown[] = [];
    public editorSettings: EditorSettings = {};
    private readonly streams: EventStreamBody[] = [];

    public get openStreams(): number {
        return this.streams.filter(stream => !stream.closed).length;
    }

    public readonly fetch = async (url: string, init?: HttpRequestInit & {readonly signal?: AbortSignal}): Promise<FakeResponse> => {
        if (!this.reachable) throw new TypeError("connection refused");
        const route = url.slice(PROJECT_API_PREFIX.length);
        const body = typeof init?.body === "string" ? JSON.parse(init.body) as {readonly path?: string, readonly gameTarget?: unknown} : {};
        if (route === "capabilities") return response(HTTP_OK, CAPABILITIES);
        if (route === "open") return response(HTTP_OK, {id: FAKE_PROJECT_ID, path: `/repo/${body.path}`, validation: this.validation});
        if (route === `${FAKE_PROJECT_ID}/build`) {
            this.builtTargets.push(body.gameTarget);
            return response(HTTP_OK, this.buildResult);
        }
        if (route === `${FAKE_PROJECT_ID}/events`) {
            const stream = new EventStreamBody();
            init?.signal?.addEventListener("abort", () => stream.close());
            this.streams.push(stream);
            return response(HTTP_OK, null, stream);
        }
        if (route === `${FAKE_PROJECT_ID}/files`) return response(HTTP_OK, []);
        if (route === `${FAKE_PROJECT_ID}/${PROJECT_EDITOR_SETTINGS_ROUTE}`) {
            if (init?.method === EDITOR_SETTINGS_UPDATE_METHOD) this.editorSettings = {...this.editorSettings, ...body as EditorSettings};
            return response(HTTP_OK, this.editorSettings);
        }
        return response(HTTP_NOT_FOUND, {error: `no route ${route}`});
    };

    public send(eventName: string, data: unknown): void {
        for (const stream of this.streams) if (!stream.closed) stream.push(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    }
}
