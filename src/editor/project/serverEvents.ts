import {ServerEventParser} from "./serverEventParser";
import type {ServerEvent} from "./serverEventParser";

export interface StreamReaderLike {
    read(): Promise<{readonly done: boolean, readonly value?: Uint8Array}>;
}

export interface StreamingResponse {
    readonly ok: boolean;
    readonly status: number;
    readonly body: {getReader(): StreamReaderLike} | null;
}

export interface StreamingRequestInit {
    readonly signal?: AbortSignal;
    readonly cache?: RequestCache;
}

export type StreamingFetch = (url: string, init: StreamingRequestInit) => Promise<StreamingResponse>;

export interface ServerEventStreamOptions {
    readonly fetch: StreamingFetch;
    readonly retryDelayMs?: number;
}

export type ServerEventListener = (data: unknown) => void;

export type ServerConnection =
    | {readonly kind: "open"; readonly reopened: boolean}
    | {readonly kind: "unreachable"}
    | {readonly kind: "refused"; readonly status: number};

export type ServerConnectionListener = (connection: ServerConnection) => Promise<void> | void;

export const DEFAULT_SERVER_EVENT_RETRY_DELAY_MS = 1000;

function parsedJsonOrUndefined(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

export class ServerEventStream {
    private readonly listeners = new Map<string, Set<ServerEventListener>>();
    private readonly latest = new Map<string, unknown>();
    private readonly connectionListeners = new Set<ServerConnectionListener>();
    private readonly retryDelayMs: number;
    private abort: AbortController | undefined;
    private retryTimer: ReturnType<typeof setTimeout> | undefined;
    private wakeRetry: (() => void) | undefined;
    private running = false;
    private openedBefore = false;
    private closed = false;

    public constructor(private readonly url: string, private readonly options: ServerEventStreamOptions) {
        this.retryDelayMs = options.retryDelayMs ?? DEFAULT_SERVER_EVENT_RETRY_DELAY_MS;
    }

    public on(eventName: string, listener: ServerEventListener): () => void {
        let named = this.listeners.get(eventName);
        if (named === undefined) this.listeners.set(eventName, named = new Set());
        const entry: ServerEventListener = data => listener(data);
        named.add(entry);
        if (!this.running && !this.closed) void this.run();
        return () => {
            named.delete(entry);
        };
    }

    public onConnection(listener: ServerConnectionListener): () => void {
        const entry: ServerConnectionListener = connection => listener(connection);
        this.connectionListeners.add(entry);
        return () => {
            this.connectionListeners.delete(entry);
        };
    }

    public retryNow(): void {
        if (this.retryTimer !== undefined) clearTimeout(this.retryTimer);
        this.wakeRetry?.();
    }

    public close(): void {
        this.closed = true;
        this.abort?.abort();
        this.retryNow();
    }

    private async run(): Promise<void> {
        this.running = true;
        try {
            while (!this.closed) {
                await this.readOnce().catch(() => undefined);
                if (this.closed) break;
                await new Promise<void>(resume => {
                    this.wakeRetry = resume;
                    this.retryTimer = setTimeout(resume, this.retryDelayMs);
                });
                this.wakeRetry = undefined;
                this.retryTimer = undefined;
            }
        } finally {
            this.running = false;
        }
    }

    private async readOnce(): Promise<void> {
        const abort = new AbortController();
        this.abort = abort;
        const response = await this.options.fetch(this.url, {signal: abort.signal, cache: "no-store"}).catch(() => undefined);
        if (this.closed) return;
        if (response === undefined) return await this.announce({kind: "unreachable"});
        if (!response.ok || response.body === null) return await this.announce({kind: "refused", status: response.status});
        void this.announce({kind: "open", reopened: this.openedBefore});
        this.openedBefore = true;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const parser = new ServerEventParser();
        for (;;) {
            const {done, value} = await reader.read();
            if (done || this.closed) return;
            if (value === undefined || value.length === 0) continue;
            for (const event of parser.push(decoder.decode(value, {stream: true}))) this.dispatch(event);
        }
    }

    private async announce(connection: ServerConnection): Promise<void> {
        for (const listener of [...this.connectionListeners]) await listener(connection);
    }

    public deliver(eventName: string, data: unknown): void {
        this.latest.set(eventName, data);
        const named = this.listeners.get(eventName);
        if (named === undefined || named.size === 0) return;
        for (const listener of [...named]) listener(data);
    }

    public onLatest(eventName: string, listener: ServerEventListener): () => void {
        const stop = this.on(eventName, listener);
        if (this.latest.has(eventName)) listener(this.latest.get(eventName));
        return stop;
    }

    private dispatch(event: ServerEvent): void {
        this.deliver(event.name, parsedJsonOrUndefined(event.data));
    }
}
