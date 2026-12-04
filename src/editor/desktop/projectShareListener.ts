import {readFile} from "fs/promises";
import {createServer} from "http";
import type {IncomingHttpHeaders, IncomingMessage, RequestListener, Server, ServerResponse} from "http";
import {createServer as createTlsServer} from "https";
import type {AddressInfo} from "net";
import type {Duplex} from "stream";
import {contentTypeOf, distFileFor, ISOLATION_HEADERS} from "../../hosts/desktop";
import {PROJECT_API_PREFIX} from "../project/projectServerApi";
import {joinOverWebSocket, refuseUpgradeWith} from "./collabSessionSockets";
import type {ProjectShare} from "./projectShare";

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
}

export interface ShareListener {
    readonly port: number;
    readonly scheme: string;
    close(): void;
}

export const HTTP_SCHEME = "http";
export const HTTPS_SCHEME = "https";

const HTTP_NOT_FOUND = 404;
const HTTP_BAD_REQUEST = 400;
const HTTP_INTERNAL_ERROR = 500;
const BODYLESS_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD"]);
const SCHEME_SEPARATOR = "://";
const UNKNOWN_ADDRESS = "";
const CLOSE_EVENT = "close";
const UPGRADE_EVENT = "upgrade";
const TEXT_CONTENT_TYPE = "text/plain; charset=utf-8";
const NEVER_ABORTED = new AbortController().signal;

interface ListenerOrigin {
    readonly scheme: string;
    readonly fallbackHost: string;
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function headersOf(incoming: IncomingHttpHeaders): Headers {
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming)) {
        if (value === undefined) continue;
        for (const each of Array.isArray(value) ? value : [value]) headers.append(name, each);
    }
    return headers;
}

async function bodyOf(incoming: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
    const chunks: Uint8Array[] = [];
    for await (const chunk of incoming) chunks.push(chunk as Uint8Array);
    return new Uint8Array(Buffer.concat(chunks));
}

async function requestOf(incoming: IncomingMessage, signal: AbortSignal, origin: ListenerOrigin): Promise<Request> {
    const method = incoming.method ?? "GET";
    const url = new URL(incoming.url ?? "/", `${origin.scheme}${SCHEME_SEPARATOR}${incoming.headers.host ?? origin.fallbackHost}`);
    const body = BODYLESS_METHODS.has(method) ? undefined : await bodyOf(incoming);
    return new Request(url, {method, headers: headersOf(incoming.headers), body, signal});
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
            outgoing.write(value);
        }
    } finally {
        signal.removeEventListener("abort", cancel);
        if (!outgoing.writableEnded) outgoing.end();
    }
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
    const respond = async (incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> => {
        const abort = new AbortController();
        outgoing.on(CLOSE_EVENT, () => abort.abort());
        let request: Request;
        try {
            request = await requestOf(incoming, abort.signal, origin);
        } catch (error) {
            await writeResponse(plainResponse(HTTP_BAD_REQUEST, describeError(error)), outgoing, abort.signal);
            return;
        }
        let response: Response;
        try {
            const clientAddress = incoming.socket.remoteAddress ?? UNKNOWN_ADDRESS;
            response = new URL(request.url).pathname.startsWith(PROJECT_API_PREFIX) ? await options.share.handle(request, clientAddress) : await options.respondToSite(request);
        } catch (error) {
            response = plainResponse(HTTP_INTERNAL_ERROR, describeError(error));
        }
        await writeResponse(response, outgoing, abort.signal).catch(() => outgoing.destroy());
    };
    const upgradedSockets = new Set<Duplex>();
    const upgrade = async (incoming: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> => {
        upgradedSockets.add(socket);
        socket.once(CLOSE_EVENT, () => upgradedSockets.delete(socket));
        try {
            const request = await requestOf(incoming, NEVER_ABORTED, origin);
            const join = options.share.sessionJoin(request, incoming.socket.remoteAddress ?? UNKNOWN_ADDRESS);
            if (join instanceof Response) await refuseUpgradeWith(socket, join);
            else joinOverWebSocket(incoming.headers, socket, head, join);
        } catch (error) {
            await refuseUpgradeWith(socket, plainResponse(HTTP_BAD_REQUEST, describeError(error))).catch(() => socket.destroy());
        }
    };
    const server = serverFor(options.tlsOrNone, (incoming, outgoing) => void respond(incoming, outgoing));
    server.on(UPGRADE_EVENT, (incoming: IncomingMessage, socket: Duplex, head: Buffer) => void upgrade(incoming, socket, head));
    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(options.port, options.host, () => {
            server.off("error", reject);
            resolve({port: (server.address() as AddressInfo).port, scheme, close: () => {
                server.close();
                server.closeAllConnections();
                for (const socket of upgradedSockets) socket.destroy();
                upgradedSockets.clear();
            }});
        });
    });
}
