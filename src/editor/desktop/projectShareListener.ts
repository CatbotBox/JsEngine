import {readFile} from "fs/promises";
import {createServer} from "http";
import type {IncomingHttpHeaders, IncomingMessage, RequestListener, Server, ServerResponse} from "http";
import {createServer as createTlsServer} from "https";
import type {AddressInfo} from "net";
import type {Duplex} from "stream";
import {contentTypeOf, distFileFor, ISOLATION_HEADERS} from "../../hosts/desktop";
import {NodeWebSocketUpgrades, refuseWebSocketUpgrade} from "../../hosts/server";
import {MAX_COLLAB_MESSAGE_BYTES} from "../project/collabProtocol";
import {PROJECT_API_PREFIX} from "../project/projectServerApi";
import type {ProjectShare} from "./projectShare";
import {errorText} from "../../engine/debugging/errorText";
import type {NetworkTransportAcceptor} from "../../engine/network";

export type SiteResponder = (request: Request) => Promise<Response>;

export interface ShareTlsCredentials {
    readonly certificate: string;
    readonly privateKey: string;
}

export interface ShareListenerOptions {
    readonly host: string;
    readonly port: number;
    readonly share: ProjectShare;
    readonly respondToSite: SiteResponder;
    readonly tlsOrNone?: ShareTlsCredentials;
    readonly unreadBodyTimeLimitMs?: number;
    readonly closeGraceMs?: number;
}

export interface ShareListener {
    readonly port: number;
    readonly scheme: string;
    close(): Promise<void>;
}

export const HTTP_SCHEME = "http";
export const HTTPS_SCHEME = "https";
export const UNREAD_BODY_TIME_LIMIT_MS = 10_000;
export const CLOSE_GRACE_MS = 1_000;

const HTTP_NOT_FOUND = 404;
const HTTP_BAD_REQUEST = 400;
const HTTP_INTERNAL_ERROR = 500;
const BODYLESS_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD"]);
const SCHEME_SEPARATOR = "://";
const UNKNOWN_ADDRESS = "";
const CLOSE_EVENT = "close";
const DATA_EVENT = "data";
const DRAIN_EVENT = "drain";
const END_EVENT = "end";
const ERROR_EVENT = "error";
const FINISH_EVENT = "finish";
const READ_ON_DEMAND: QueuingStrategy<Uint8Array> = {highWaterMark: 0};
const REQUEST_CUT_OFF = "the connection closed before the whole request arrived";
const UPGRADE_EVENT = "upgrade";
const TEXT_CONTENT_TYPE = "text/plain; charset=utf-8";
const NEVER_ABORTED = new AbortController().signal;

interface ListenerOrigin {
    readonly scheme: string;
    readonly fallbackHost: string;
}

function headersOf(incoming: IncomingHttpHeaders): Headers {
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming)) {
        if (value === undefined) continue;
        for (const each of Array.isArray(value) ? value : [value]) headers.append(name, each);
    }
    return headers;
}

function bodyStreamOf(incoming: IncomingMessage): ReadableStream<Uint8Array> {
    return new ReadableStream<Uint8Array>({
        start: controller => {
            let settled = false;
            const settle = (finish: () => void): void => {
                if (settled) return;
                settled = true;
                finish();
            };
            incoming.on(DATA_EVENT, (chunk: Uint8Array) => {
                if (settled) return;
                controller.enqueue(new Uint8Array(chunk));
                incoming.pause();
            });
            incoming.on(END_EVENT, () => settle(() => controller.close()));
            incoming.on(CLOSE_EVENT, () => settle(() => controller.error(new Error(REQUEST_CUT_OFF))));
            incoming.on(ERROR_EVENT, error => settle(() => controller.error(error)));
            incoming.pause();
        },
        pull: () => void incoming.resume(),
    }, READ_ON_DEMAND);
}

function headOf(incoming: IncomingMessage, signal: AbortSignal, origin: ListenerOrigin): Request {
    const url = new URL(incoming.url ?? "/", `${origin.scheme}${SCHEME_SEPARATOR}${incoming.headers.host ?? origin.fallbackHost}`);
    return new Request(url, {method: incoming.method ?? "GET", headers: headersOf(incoming.headers), signal});
}

function carriesBody(incoming: IncomingMessage): boolean {
    return !BODYLESS_METHODS.has(incoming.method ?? "GET");
}

function withBody(head: Request, incoming: IncomingMessage): Request {
    return carriesBody(incoming) ? new Request(head, {body: bodyStreamOf(incoming), duplex: "half"} as RequestInit) : head;
}

function dropUnreadBody(incoming: IncomingMessage, timeLimitMs: number): void {
    if (!carriesBody(incoming) || incoming.readableEnded) return;
    const cutOff = setTimeout(() => incoming.socket.destroy(), timeLimitMs);
    incoming.on(END_EVENT, () => clearTimeout(cutOff));
    incoming.on(CLOSE_EVENT, () => clearTimeout(cutOff));
    incoming.removeAllListeners(DATA_EVENT);
    incoming.resume();
}

function written(outgoing: ServerResponse): Promise<void> {
    return new Promise(resolve => {
        const done = (): void => {
            outgoing.off(DRAIN_EVENT, done);
            outgoing.off(CLOSE_EVENT, done);
            resolve();
        };
        outgoing.on(DRAIN_EVENT, done);
        outgoing.on(CLOSE_EVENT, done);
    });
}

async function writeResponse(response: Response, outgoing: ServerResponse, signal: AbortSignal): Promise<void> {
    const headers: Record<string, string> = {};
    response.headers.forEach((value, name) => headers[name] = value);
    outgoing.writeHead(response.status, headers);
    const body = response.body;
    if (body === null) {
        outgoing.end();
        return;
    }
    outgoing.flushHeaders();
    const reader = body.getReader();
    const cancel = (): void => void reader.cancel().catch(() => undefined);
    signal.addEventListener("abort", cancel);
    try {
        for (;;) {
            const {done, value} = await reader.read();
            if (done || signal.aborted) break;
            if (!outgoing.write(value)) await written(outgoing);
        }
    } finally {
        signal.removeEventListener("abort", cancel);
        if (!outgoing.writableEnded) outgoing.end();
    }
}

function sentOrClosed(outgoing: ServerResponse): Promise<void> {
    return new Promise(resolve => {
        outgoing.once(FINISH_EVENT, () => resolve());
        outgoing.once(CLOSE_EVENT, () => resolve());
    });
}

async function allWithin(answers: Iterable<Promise<void>>, timeLimitMs: number): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLong = new Promise<void>(resolve => timer = setTimeout(resolve, timeLimitMs));
    await Promise.race([Promise.all(answers), tooLong]);
    clearTimeout(timer);
}

function plainResponse(status: number, text: string): Response {
    return new Response(text, {status, headers: {...ISOLATION_HEADERS, "Content-Type": TEXT_CONTENT_TYPE}});
}

export function distSiteResponder(distDirectory: string): SiteResponder {
    return async request => {
        const path = distFileFor(distDirectory, new URL(request.url).pathname);
        if (path === undefined) return plainResponse(HTTP_NOT_FOUND, "Not found");
        return new Response(new Uint8Array(await readFile(path)), {headers: {...ISOLATION_HEADERS, "Content-Type": contentTypeOf(path)}});
    };
}

function serverFor(tlsOrNone: ShareTlsCredentials | undefined, listener: RequestListener): Server {
    return tlsOrNone === undefined ? createServer(listener) : createTlsServer({cert: tlsOrNone.certificate, key: tlsOrNone.privateKey}, listener);
}

export function listenForSharedEditors(options: ShareListenerOptions): Promise<ShareListener> {
    const scheme = options.tlsOrNone === undefined ? HTTP_SCHEME : HTTPS_SCHEME;
    const origin: ListenerOrigin = {scheme, fallbackHost: `${options.host}:${options.port}`};
    const unreadBodyTimeLimitMs = options.unreadBodyTimeLimitMs ?? UNREAD_BODY_TIME_LIMIT_MS;
    const responseTo = async (incoming: IncomingMessage, signal: AbortSignal): Promise<Response> => {
        let head: Request;
        try {
            head = headOf(incoming, signal, origin);
        } catch (error) {
            return plainResponse(HTTP_BAD_REQUEST, errorText(error));
        }
        try {
            if (!new URL(head.url).pathname.startsWith(PROJECT_API_PREFIX)) return await options.respondToSite(head);
            return await options.share.handle(withBody(head, incoming), incoming.socket.remoteAddress ?? UNKNOWN_ADDRESS);
        } catch (error) {
            return plainResponse(HTTP_INTERNAL_ERROR, errorText(error));
        }
    };
    const answers = new Set<Promise<void>>();
    const respond = async (incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> => {
        const answered = sentOrClosed(outgoing);
        answers.add(answered);
        void answered.then(() => answers.delete(answered));
        const abort = new AbortController();
        outgoing.on(CLOSE_EVENT, () => abort.abort());
        const response = await responseTo(incoming, abort.signal);
        await writeResponse(response, outgoing, abort.signal).catch(() => outgoing.destroy());
        dropUnreadBody(incoming, unreadBodyTimeLimitMs);
    };
    const upgrades = new NodeWebSocketUpgrades({maxMessageBytes: MAX_COLLAB_MESSAGE_BYTES});
    const acceptorFor = (incoming: IncomingMessage): NetworkTransportAcceptor | Response => {
        try {
            return options.share.sessionJoin(headOf(incoming, NEVER_ABORTED, origin));
        } catch (error) {
            return plainResponse(HTTP_BAD_REQUEST, errorText(error));
        }
    };
    const upgrade = (incoming: IncomingMessage, socket: Duplex, head: Buffer): void => {
        const accept = acceptorFor(incoming);
        if (accept instanceof Response) void refuseWebSocketUpgrade(socket, accept);
        else upgrades.accept(incoming, socket, head, accept);
    };
    const server = serverFor(options.tlsOrNone, (incoming, outgoing) => void respond(incoming, outgoing));
    server.on(UPGRADE_EVENT, (incoming: IncomingMessage, socket: Duplex, head: Buffer) => upgrade(incoming, socket, head));
    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(options.port, options.host, () => {
            server.off("error", reject);
            resolve({port: (server.address() as AddressInfo).port, scheme, close: async () => {
                server.close();
                upgrades.close();
                await allWithin(answers, options.closeGraceMs ?? CLOSE_GRACE_MS);
                server.closeAllConnections();
            }});
        });
    });
}
