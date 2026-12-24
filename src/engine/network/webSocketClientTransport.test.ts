import {describe, expect, test} from "../testing/harness";
import {waitUntil} from "../testing/promises";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkLink, NetworkLinkState} from "./networkLink";
import type {NetworkTransportConnection} from "./networkTransport";
import {CLOSE_AFTER_ERROR_WAIT_MS, WebSocketClientTransport} from "./webSocketClientTransport";
import type {WebSocketConstructor, WebSocketLike} from "./webSocketClientTransport";

const INSECURE_URL = "ws://192.168.1.20:7777";
const HANDSHAKE_ERROR = "Received network error or non-101 status code.";
const ABNORMAL_CLOSURE_CODE = 1006;
const TRY_AGAIN_LATER_CODE = 1013;
const SERVER_FULL = "server full";
const PAST_THE_WAIT_MS = CLOSE_AFTER_ERROR_WAIT_MS * 2;
const SECURITY_ERROR = "An insecure WebSocket connection may not be initiated from a page loaded over HTTPS.";

class RefusingWebSocket {
    public constructor() {
        throw new Error(SECURITY_ERROR);
    }
}

class FakeWebSocket implements WebSocketLike {
    public static last: FakeWebSocket;
    public binaryType = "";
    public readonly readyState = 0;
    public onopen: WebSocketLike["onopen"] = null;
    public onmessage: WebSocketLike["onmessage"] = null;
    public onclose: WebSocketLike["onclose"] = null;
    public onerror: WebSocketLike["onerror"] = null;

    public constructor() {
        FakeWebSocket.last = this;
    }

    public send(): void {
    }

    public close(): void {
    }
}

interface WatchedConnection {
    readonly socket: FakeWebSocket;
    readonly connection: NetworkTransportConnection;
    readonly reports: string[];
}

function watchedConnection(): WatchedConnection {
    const reports: string[] = [];
    const connection = new WebSocketClientTransport(FakeWebSocket).connect(INSECURE_URL, {
        opened: () => reports.push("opened"),
        received: () => reports.push("received"),
        closed: (reason, detail) => reports.push(`${reason}: ${detail}`),
    });
    return {socket: FakeWebSocket.last, connection, reports};
}

function pastTheWait(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, PAST_THE_WAIT_MS));
}

describe("a WebSocket that fails", () => {
    test("with an error and no close, as on node 22, ends the connection once as refused, with the error's message", async () => {
        const {socket, reports} = watchedConnection();
        socket.onerror?.({message: HANDSHAKE_ERROR});
        socket.onerror?.({message: HANDSHAKE_ERROR});
        expect(reports).toEqual([]);
        expect(await waitUntil(() => reports.length > 0)).toBe(true);
        await pastTheWait();
        socket.onclose?.({code: ABNORMAL_CLOSURE_CODE, reason: ""});
        expect(reports).toEqual([`${NetworkCloseReason.Refused}: the WebSocket could not connect: ${HANDSHAKE_ERROR}`]);
    });

    test("with an error that says nothing still ends the connection", async () => {
        const {socket, reports} = watchedConnection();
        socket.onerror?.({});
        expect(await waitUntil(() => reports.length > 0)).toBe(true);
        expect(reports).toEqual([`${NetworkCloseReason.Refused}: the WebSocket could not connect`]);
    });

    test("with an error and then a close is reported at the close, once, with the close's code and reason", async () => {
        const {socket, reports} = watchedConnection();
        const expected = [`${NetworkCloseReason.Refused}: WebSocket closed with code ${TRY_AGAIN_LATER_CODE}: ${SERVER_FULL}`];
        socket.onerror?.({message: HANDSHAKE_ERROR});
        socket.onclose?.({code: TRY_AGAIN_LATER_CODE, reason: SERVER_FULL});
        expect(reports).toEqual(expected);
        await pastTheWait();
        expect(reports).toEqual(expected);
    });

    test("with a close alone is reported at once with its code", () => {
        const {socket, reports} = watchedConnection();
        socket.onclose?.({code: ABNORMAL_CLOSURE_CODE, reason: ""});
        expect(reports).toEqual([`${NetworkCloseReason.Refused}: WebSocket closed with code ${ABNORMAL_CLOSURE_CODE}`]);
    });

    test("after it opened ends the connection at its close, not at the error", async () => {
        const {socket, reports} = watchedConnection();
        socket.onopen?.({});
        socket.onerror?.({message: HANDSHAKE_ERROR});
        await pastTheWait();
        expect(reports).toEqual(["opened"]);
        socket.onclose?.({code: ABNORMAL_CLOSURE_CODE, reason: ""});
        expect(reports).toEqual(["opened", `${NetworkCloseReason.TransportError}: WebSocket closed with code ${ABNORMAL_CLOSURE_CODE}`]);
    });

    test("and is given up by the game before its close came reports nothing", async () => {
        const {socket, connection, reports} = watchedConnection();
        socket.onerror?.({message: HANDSHAKE_ERROR});
        connection.close();
        await pastTheWait();
        expect(reports).toEqual([]);
    });
});

test("a WebSocket constructor that throws closes the link at once as refused, naming the URL and the error, instead of throwing", () => {
    const link = new NetworkLink(() => 0);
    link.connect(new WebSocketClientTransport(RefusingWebSocket as unknown as WebSocketConstructor), INSECURE_URL);
    expect([link.state, link.closeReason]).toEqual([NetworkLinkState.Closed, NetworkCloseReason.Refused]);
    expect(link.closeDetail.includes(INSECURE_URL) && link.closeDetail.includes(SECURITY_ERROR)).toBe(true);
    link.close();
    expect(link.closeReason).toBe(NetworkCloseReason.Refused);
});
