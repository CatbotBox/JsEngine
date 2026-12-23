import {expect, test} from "../testing/harness";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkLink, NetworkLinkState} from "./networkLink";
import {WebSocketClientTransport} from "./webSocketClientTransport";
import type {WebSocketConstructor} from "./webSocketClientTransport";

const INSECURE_URL = "ws://192.168.1.20:7777";
const SECURITY_ERROR = "An insecure WebSocket connection may not be initiated from a page loaded over HTTPS.";

class RefusingWebSocket {
    public constructor() {
        throw new Error(SECURITY_ERROR);
    }
}

test("a WebSocket constructor that throws closes the link at once as refused, naming the URL and the error, instead of throwing", () => {
    const link = new NetworkLink(() => 0);
    link.connect(new WebSocketClientTransport(RefusingWebSocket as unknown as WebSocketConstructor), INSECURE_URL);
    expect([link.state, link.closeReason]).toEqual([NetworkLinkState.Closed, NetworkCloseReason.Refused]);
    expect(link.closeDetail.includes(INSECURE_URL) && link.closeDetail.includes(SECURITY_ERROR)).toBe(true);
    link.close();
    expect(link.closeReason).toBe(NetworkCloseReason.Refused);
});
