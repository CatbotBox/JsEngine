import {decodeCollabMessage, encodeCollabMessage, isCollabClientMessage, isCollabServerMessage, PROJECT_SESSION_ROUTE, SESSION_MEMBER_EVENT, SESSION_MEMBER_QUERY_PARAMETER, SESSION_MESSAGE_EVENT} from "./collabProtocol";
import type {CollabClientMessage, CollabServerMessage} from "./collabProtocol";
import type {CollabJoinOptions, CollabMembership, CollabRoom} from "./collabRoom";
import type {HttpFetch} from "./httpFetch";
import {projectApiUrl} from "./projectServerApi";
import {ServerEventParser} from "./serverEventParser";
import type {StreamingFetch} from "./serverEvents";

export interface CollabChannelHandlers {
    received(message: CollabServerMessage): void;
    closed(reason: string): void;
}

export interface CollabChannel {
    send(message: CollabClientMessage): void;
    close(): void;
}

export type CollabChannelOpener = (handlers: CollabChannelHandlers) => CollabChannel;

export interface CollabWebSocketMessageEvent {
    readonly data: unknown;
}

export interface CollabWebSocketCloseEvent {
    readonly code: number;
    readonly reason: string;
}

export interface CollabWebSocket {
    readonly readyState: number;
    onopen: ((event: unknown) => unknown) | null;
    onmessage: ((event: CollabWebSocketMessageEvent) => unknown) | null;
    onclose: ((event: CollabWebSocketCloseEvent) => unknown) | null;
    onerror: ((event: unknown) => unknown) | null;
    send(text: string): void;
    close(code?: number, reason?: string): void;
}

export type CollabWebSocketConstructor = new (url: string) => CollabWebSocket;

export const SESSION_ENDED = "the project server ended the collaboration session";
export const SESSION_UNREACHABLE = "the project server offers no collaboration session here";

const WEBSOCKET_CONNECTING = 0;
const WEBSOCKET_OPEN = 1;
const WEBSOCKET_NORMAL_CLOSURE = 1000;
const HTTP_SCHEME = "http:";
const HTTPS_SCHEME = "https:";
const WS_SCHEME = "ws:";
const WSS_SCHEME = "wss:";
const RELATIVE_URL_BASE = "http://relative.invalid";
const JSON_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/json"};
const NO_STORE: RequestCache = "no-store";
const POST_METHOD = "POST";

export function projectSessionRoute(projectId: string): string {
    return projectApiUrl(`${encodeURIComponent(projectId)}/${PROJECT_SESSION_ROUTE}`);
}

export function webSocketSessionUrl(origin: string, projectId: string): string | undefined {
    const url = new URL(projectSessionRoute(projectId), origin);
    if (url.protocol === HTTP_SCHEME) url.protocol = WS_SCHEME;
    else if (url.protocol === HTTPS_SCHEME) url.protocol = WSS_SCHEME;
    else return undefined;
    return url.href;
}

function closeReasonOf(event: CollabWebSocketCloseEvent): string {
    return event.reason.length > 0 ? event.reason : `${SESSION_ENDED} (WebSocket code ${event.code})`;
}

class WebSocketCollabChannel implements CollabChannel {
    private readonly queued: string[] = [];
    private reported = false;

    public constructor(private readonly socket: CollabWebSocket, private readonly handlers: CollabChannelHandlers) {
        socket.onopen = () => this.flush();
        socket.onmessage = event => this.receive(event.data);
        socket.onclose = event => this.report(closeReasonOf(event));
        socket.onerror = () => undefined;
    }

    public send(message: CollabClientMessage): void {
        if (this.reported) return;
        const text = encodeCollabMessage(message);
        if (this.socket.readyState === WEBSOCKET_OPEN) this.socket.send(text);
        else if (this.socket.readyState === WEBSOCKET_CONNECTING) this.queued.push(text);
    }

    public close(): void {
        this.reported = true;
        this.socket.close(WEBSOCKET_NORMAL_CLOSURE);
    }

    private flush(): void {
        for (const text of this.queued.splice(0)) this.socket.send(text);
    }

    private receive(data: unknown): void {
        if (this.reported || typeof data !== "string") return;
        const message = decodeCollabMessage(data);
        if (isCollabServerMessage(message)) this.handlers.received(message);
    }

    private report(reason: string): void {
        if (this.reported) return;
        this.reported = true;
        this.handlers.closed(reason);
    }
}

export function webSocketCollabChannel(url: string, construct: CollabWebSocketConstructor): CollabChannelOpener {
    return handlers => new WebSocketCollabChannel(new construct(url), handlers);
}

function withQueryParameter(url: string, name: string, value: string): string {
    const parsed = new URL(url, RELATIVE_URL_BASE);
    parsed.searchParams.set(name, value);
    return parsed.origin === RELATIVE_URL_BASE ? `${parsed.pathname}${parsed.search}` : parsed.href;
}

class StreamedCollabChannel implements CollabChannel {
    private readonly abort = new AbortController();
    private readonly queued: CollabClientMessage[] = [];
    private memberKey: string | undefined;
    private sending: Promise<void> = Promise.resolve();
    private reported = false;

    public constructor(private readonly fetch: HttpFetch & StreamingFetch, private readonly sessionUrl: string, private readonly handlers: CollabChannelHandlers) {
        void this.read().then(() => this.report(SESSION_ENDED), () => this.report(this.abort.signal.aborted ? SESSION_ENDED : SESSION_UNREACHABLE));
    }

    public send(message: CollabClientMessage): void {
        if (this.reported) return;
        if (this.memberKey === undefined) this.queued.push(message);
        else this.post(this.memberKey, message);
    }

    public close(): void {
        this.reported = true;
        this.abort.abort();
    }

    private async read(): Promise<void> {
        const streaming: StreamingFetch = this.fetch;
        const response = await streaming(this.sessionUrl, {signal: this.abort.signal, cache: NO_STORE});
        if (!response.ok || response.body === null) throw new Error(`${this.sessionUrl}: HTTP ${response.status}`);
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const parser = new ServerEventParser();
        for (;;) {
            const {done, value} = await reader.read();
            if (done || this.reported) return;
            if (value === undefined || value.length === 0) continue;
            for (const event of parser.push(decoder.decode(value, {stream: true}))) this.dispatch(event.name, event.data);
        }
    }

    private dispatch(name: string, data: string): void {
        const decoded = decodeCollabMessage(data);
        if (name === SESSION_MEMBER_EVENT) {
            const key = (decoded as {readonly key?: unknown} | undefined)?.key;
            if (typeof key !== "string") return;
            this.memberKey = key;
            for (const message of this.queued.splice(0)) this.post(key, message);
            return;
        }
        if (name === SESSION_MESSAGE_EVENT && isCollabServerMessage(decoded)) this.handlers.received(decoded);
    }

    private post(key: string, message: CollabClientMessage): void {
        const url = withQueryParameter(this.sessionUrl, SESSION_MEMBER_QUERY_PARAMETER, key);
        this.sending = this.sending.then(async () => {
            if (this.reported) return;
            const response = await this.fetch(url, {method: POST_METHOD, body: encodeCollabMessage(message), headers: JSON_HEADERS});
            if (!response.ok) this.report(`${SESSION_ENDED}: HTTP ${response.status}`);
        }).catch(() => this.report(SESSION_UNREACHABLE));
    }

    private report(reason: string): void {
        if (this.reported) return;
        this.reported = true;
        this.abort.abort();
        this.handlers.closed(reason);
    }
}

export function streamedCollabChannel(fetch: HttpFetch & StreamingFetch, projectId: string): CollabChannelOpener {
    const sessionUrl = projectSessionRoute(projectId);
    return handlers => new StreamedCollabChannel(fetch, sessionUrl, handlers);
}

function overTheWire<T>(message: T): unknown {
    return decodeCollabMessage(JSON.stringify(message));
}

export const LINK_DROPPED = "the connection to the project server dropped";
export const LINK_UNREACHABLE = "the project server cannot be reached";

export class MemoryCollabLink {
    public unreachable = false;
    private readonly toClient: (() => void)[] = [];
    private readonly drops = new Set<() => void>();
    private held = false;
    private flushScheduled = false;

    public constructor(private readonly room: CollabRoom, private readonly options: CollabJoinOptions = {}) {
    }

    public readonly open: CollabChannelOpener = handlers => {
        if (this.unreachable) {
            setTimeout(() => handlers.closed(LINK_UNREACHABLE), 0);
            return {send: () => undefined, close: () => undefined};
        }
        let open = true;
        let membership: CollabMembership | undefined;
        const dropped = (): void => {
            if (!open) return;
            open = false;
            membership?.leave();
            membership = undefined;
            setTimeout(() => handlers.closed(LINK_DROPPED), 0);
        };
        this.drops.add(dropped);
        const deliver = (action: () => void): void => {
            this.toClient.push(() => {
                if (open) action();
            });
            this.scheduleFlush();
        };
        membership = this.room.join({
            send: message => {
                const delivered = overTheWire(message);
                deliver(() => {
                    if (isCollabServerMessage(delivered)) handlers.received(delivered);
                });
            },
            close: reason => deliver(() => {
                open = false;
                handlers.closed(reason);
            }),
        }, this.options);
        return {
            send: message => {
                const delivered = overTheWire(message);
                setTimeout(() => {
                    if (open && isCollabClientMessage(delivered)) membership?.receive(delivered);
                }, 0);
            },
            close: () => {
                open = false;
                this.drops.delete(dropped);
                membership?.leave();
                membership = undefined;
            },
        };
    };

    public drop(): void {
        for (const dropped of [...this.drops]) dropped();
        this.drops.clear();
    }

    public hold(): void {
        this.held = true;
    }

    public release(): void {
        this.held = false;
        this.scheduleFlush();
    }

    private scheduleFlush(): void {
        if (this.held || this.flushScheduled) return;
        this.flushScheduled = true;
        setTimeout(() => {
            this.flushScheduled = false;
            while (!this.held && this.toClient.length > 0) this.toClient.shift()!();
        }, 0);
    }
}
