import {describe, expect, test} from "../testing/harness";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkLink, NetworkLinkState} from "./networkLink";
import type {NetworkTransportHandlers} from "./networkTransport";
import {WebSocketClientTransport} from "./webSocketClientTransport";
import type {WebSocketLike} from "./webSocketClientTransport";

const INSECURE_URL = "ws://192.168.1.20:7777";
const SECURITY_ERROR = "An insecure WebSocket connection may not be initiated from a page loaded over HTTPS.";
const START_MS = 0;

class RefusingWebSocket {
    public constructor(url: string) {
        throw new Error(`${SECURITY_ERROR} (${url})`);
    }
}

interface ClosedReport {
    readonly reason: NetworkCloseReason;
    readonly detail: string;
}

function recordingHandlers(closes: ClosedReport[]): NetworkTransportHandlers {
    return {
        opened: () => undefined,
        received: () => undefined,
        closed: (reason, detail) => closes.push({reason, detail}),
    };
}

describe("WebSocketClientTransport", () => {
    test("a WebSocket constructor that throws reports a refused close naming the URL and the error instead of throwing", () => {
        const transport = new WebSocketClientTransport(RefusingWebSocket as unknown as new (url: string) => WebSocketLike);
        const closes: ClosedReport[] = [];
        const connection = transport.connect(INSECURE_URL, recordingHandlers(closes));
        connection.close();
        expect(closes.length).toBe(1);
        expect(closes[0].reason).toBe(NetworkCloseReason.Refused);
        expect(closes[0].detail.includes(INSECURE_URL) && closes[0].detail.includes(SECURITY_ERROR)).toBe(true);
    });

    test("a link connecting through it closes at once with that reason", () => {
        const link = new NetworkLink(() => START_MS);
        link.connect(new WebSocketClientTransport(RefusingWebSocket as unknown as new (url: string) => WebSocketLike), INSECURE_URL);
        expect([link.state, link.closeReason]).toEqual([NetworkLinkState.Closed, NetworkCloseReason.Refused]);
        expect(link.closeDetail.includes(SECURITY_ERROR)).toBe(true);
    });
});
