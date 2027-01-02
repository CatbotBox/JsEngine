import {createHash} from "crypto";
import type {IncomingHttpHeaders, IncomingMessage} from "http";
import {STATUS_CODES} from "http";
import type {Duplex} from "stream";
import {
    closeReasonOfWebSocketCode,
    NetworkCloseReason,
    WEBSOCKET_NORMAL_CLOSURE_CODE,
    webSocketCloseDetail,
} from "../../engine/network";
import type {NetworkTransportAcceptor, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network";
import {webSocketCloseFrame, webSocketFrame, WebSocketFrameReader, WebSocketOpcode, WEBSOCKET_PROTOCOL_ERROR_CODE, WEBSOCKET_UNSUPPORTED_DATA_CODE} from "./webSocketFrames";
import {clientKeyOf} from "./clientAddress";
import {AddresslessConnectionWarning, chosenWebSocketServerLimits, FOREIGN_PAGE_BODY, FOREIGN_PAGE_STATUS, isAllowedOrigin, LISTENER_CLOSED_DETAIL, ORIGIN_HEADER, tooFarBehindDetail, UPGRADE_REQUIRED_BODY, UPGRADE_REQUIRED_STATUS} from "./webSocketServerLimits";
import type {ChosenWebSocketServerLimits, WebSocketServerLimits} from "./webSocketServerLimits";

const WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const SUPPORTED_VERSION = "13";
const UPGRADE_TOKEN = "websocket";
const KEY_OF_SIXTEEN_BYTES = /^[A-Za-z0-9+/]{22}==$/;
const HTTP_BAD_REQUEST = 400;
const DEFAULT_CLOSE_GRACE_MS = 2000;
const CONNECTION_LOST_DETAIL = "the connection was lost";
const HTTP_LINE_END = "\r\n";
const FRAMING_HEADERS: ReadonlySet<string> = new Set(["connection", "content-length", "transfer-encoding"]);

export interface NodeWebSocketLimits extends WebSocketServerLimits {
    readonly closeGraceMs?: number;
}

function headerText(headers: IncomingHttpHeaders, name: string): string {
    const value = headers[name];
    return (Array.isArray(value) ? value.join(",") : value ?? "").trim();
}

function acceptKeyOf(key: string): string {
    return createHash("sha1").update(key + WEBSOCKET_GUID).digest("base64");
}

function upgradeProblem(headers: IncomingHttpHeaders): Response | undefined {
    if (headerText(headers, "upgrade").toLowerCase() !== UPGRADE_TOKEN || !KEY_OF_SIXTEEN_BYTES.test(headerText(headers, "sec-websocket-key"))) {
        return new Response(UPGRADE_REQUIRED_BODY, {status: HTTP_BAD_REQUEST});
    }
    if (headerText(headers, "sec-websocket-version") === SUPPORTED_VERSION) return undefined;
    return new Response(`WebSocket version ${SUPPORTED_VERSION} only`, {status: UPGRADE_REQUIRED_STATUS, headers: {"Sec-WebSocket-Version": SUPPORTED_VERSION}});
}

function endThenDestroy(socket: Duplex, closeGraceMs: number): void {
    socket.end();
    const destroyed = setTimeout(() => socket.destroy(), closeGraceMs);
    socket.once("close", () => clearTimeout(destroyed));
}

export async function refuseWebSocketUpgrade(socket: Duplex, response: Response, closeGraceMs: number = DEFAULT_CLOSE_GRACE_MS): Promise<void> {
    socket.on("error", () => socket.destroy());
    const body = Buffer.from(await response.arrayBuffer());
    const lines = [`HTTP/1.1 ${response.status} ${STATUS_CODES[response.status] ?? ""}`, "Connection: close", `Content-Length: ${body.length}`];
    response.headers.forEach((value, name) => {
        if (!FRAMING_HEADERS.has(name)) lines.push(`${name}: ${value}`);
    });
    socket.resume();
    socket.write(lines.join(HTTP_LINE_END) + HTTP_LINE_END + HTTP_LINE_END);
    socket.write(body);
    endThenDestroy(socket, closeGraceMs);
}

function closeReasonOfRefusal(code: number): NetworkCloseReason {
    return code === WEBSOCKET_PROTOCOL_ERROR_CODE || code === WEBSOCKET_UNSUPPORTED_DATA_CODE ? NetworkCloseReason.MalformedMessage : closeReasonOfWebSocketCode(code);
}

class NodeWebSocketConnection implements NetworkTransportConnection {
    private handlers: NetworkTransportHandlers | undefined;
    private finished = false;
    private readonly reader: WebSocketFrameReader;

    public constructor(private readonly socket: Duplex, private readonly limits: ChosenWebSocketServerLimits, private readonly closeGraceMs: number, private readonly connections: Set<NodeWebSocketConnection>, public readonly clientAddressOrNone: string | undefined) {
        this.reader = new WebSocketFrameReader({
            message: bytes => this.handlers!.received(bytes),
            ping: payload => this.write(webSocketFrame(WebSocketOpcode.Pong, payload)),
            peerClosed: (code, reason) => this.closeWith(WEBSOCKET_NORMAL_CLOSURE_CODE, closeReasonOfWebSocketCode(code), webSocketCloseDetail(code, reason)),
            refused: (code, detail) => this.closeWith(code, closeReasonOfRefusal(code), detail),
        }, limits.maxMessageBytes);
    }

    public open(accept: NetworkTransportAcceptor, head: Uint8Array): void {
        const socket = this.socket;
        this.connections.add(this);
        const lost = (): void => this.lose(CONNECTION_LOST_DETAIL);
        socket.on("error", lost);
        socket.on("close", lost);
        socket.on("end", lost);
        this.handlers = accept(this);
        if (!this.finished) this.handlers.opened();
        socket.on("data", (chunk: Uint8Array) => this.reader.read(chunk));
        if (head.length > 0) this.reader.read(head);
    }

    public send(message: Uint8Array): void {
        this.write(webSocketFrame(WebSocketOpcode.Binary, message));
    }

    public close(): void {
        this.finish(WEBSOCKET_NORMAL_CLOSURE_CODE);
    }

    public closeFromListener(): void {
        this.closeWith(WEBSOCKET_NORMAL_CLOSURE_CODE, NetworkCloseReason.ClosedLocally, LISTENER_CLOSED_DETAIL);
    }

    private write(frame: Uint8Array): void {
        if (this.finished) return;
        this.socket.write(frame);
        if (this.socket.writableLength > this.limits.maxUnsentBytes) this.lose(tooFarBehindDetail(this.limits.maxUnsentBytes));
    }

    private closeWith(code: number, reason: NetworkCloseReason, detail: string): void {
        if (this.finished) return;
        this.finish(code);
        this.handlers?.closed(reason, detail);
    }

    private finish(code: number): void {
        if (this.finished) return;
        this.stop();
        this.socket.write(webSocketCloseFrame(code));
        endThenDestroy(this.socket, this.closeGraceMs);
    }

    private lose(detail: string): void {
        this.socket.destroy();
        if (this.finished) return;
        this.stop();
        this.handlers?.closed(NetworkCloseReason.TransportError, detail);
    }

    private stop(): void {
        this.finished = true;
        this.reader.stop();
        this.connections.delete(this);
    }
}

export class NodeWebSocketUpgrades {
    private readonly limits: ChosenWebSocketServerLimits;
    private readonly allowedOriginsOrNoneForAll: readonly string[] | undefined;
    private readonly closeGraceMs: number;
    private readonly connections = new Set<NodeWebSocketConnection>();
    private readonly addresslessWarning: AddresslessConnectionWarning;

    public constructor(limits: NodeWebSocketLimits = {}) {
        this.limits = chosenWebSocketServerLimits(limits);
        this.allowedOriginsOrNoneForAll = limits.allowedOriginsOrNoneForAll;
        this.closeGraceMs = limits.closeGraceMs ?? DEFAULT_CLOSE_GRACE_MS;
        this.addresslessWarning = new AddresslessConnectionWarning(limits.warnWithoutClientAddress === true);
    }

    public accept(request: IncomingMessage, socket: Duplex, head: Uint8Array, accept: NetworkTransportAcceptor): void {
        const headers = {get: (name: string): string | null => headerText(request.headers, name) || null}, isForeign = !isAllowedOrigin(headers.get(ORIGIN_HEADER), this.allowedOriginsOrNoneForAll);
        const problem = isForeign ? new Response(FOREIGN_PAGE_BODY, {status: FOREIGN_PAGE_STATUS}) : upgradeProblem(request.headers);
        if (problem !== undefined) {
            void refuseWebSocketUpgrade(socket, problem, this.closeGraceMs);
            return;
        }
        const accepted = ["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", `Sec-WebSocket-Accept: ${acceptKeyOf(headerText(request.headers, "sec-websocket-key"))}`];
        socket.write(accepted.join(HTTP_LINE_END) + HTTP_LINE_END + HTTP_LINE_END);
        const clientAddressOrNone = clientKeyOf(request.socket.remoteAddress, headers);
        this.addresslessWarning.noteClientKey(clientAddressOrNone);
        new NodeWebSocketConnection(socket, this.limits, this.closeGraceMs, this.connections, clientAddressOrNone).open(accept, head);
    }

    public close(): void {
        for (const connection of [...this.connections]) connection.closeFromListener();
    }
}
