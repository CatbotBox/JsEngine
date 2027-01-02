import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {NetworkCloseReason} from "../../engine/network";
import type {NetworkListener} from "../../engine/network";
import {hasFeature} from "../../engine/platform";
import {BunWebSocketServerTransport} from "./bunWebSocketServerTransport";
import {BunWebSocketUpgrades} from "./bunWebSocketUpgrades";
import {webSocketFrame, WebSocketOpcode} from "./webSocketFrames";
import {acceptorInto, bytesOf, clientFrame, HEADERS_END, patterned, rawClient, upgradedClient, upgradeText, waitUntil} from "./webSocketTestClient";
import type {Accepted} from "./webSocketTestClient";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const MAX_MESSAGE_BYTES = 70_000;
const MAX_UNSENT_BYTES = 200_000;
const LARGE_MESSAGE_BYTES = 66_000;
const PAGE_TEXT = "a page beside the socket";
const SOCKET_PATH = "/socket";
const LIMITS = {maxMessageBytes: MAX_MESSAGE_BYTES, maxUnsentBytes: MAX_UNSENT_BYTES};

let listener: NetworkListener;
let accepted: Accepted[];

if (hasFeature("bun")) describe("bun's WebSocket server transport", () => {
    beforeEach(() => {
        accepted = [];
        listener = new BunWebSocketServerTransport({hostname: LOOPBACK, ...LIMITS}).listen(ANY_FREE_PORT, acceptorInto(accepted));
    });

    afterEach(() => listener.close());

    test("binary messages pass both ways; text and messages above the cap close the connection with the reason", async () => {
        const talking = await upgradedClient(listener.port, accepted, clientFrame(WebSocketOpcode.Binary, bytesOf(1, 2)));
        expect(await waitUntil(() => talking.server.received.length === 1)).toBe(true);
        expect([talking.server.opened, talking.server.received]).toEqual([true, [[1, 2]]]);
        talking.server.connection.send(bytesOf(3));
        const sent = [...webSocketFrame(WebSocketOpcode.Binary, bytesOf(3))];
        expect(await waitUntil(() => talking.frames().length === sent.length)).toBe(true);
        expect(talking.frames()).toEqual(sent);
        const texting = await upgradedClient(listener.port, accepted, clientFrame(WebSocketOpcode.Text, bytesOf(65)));
        const flooding = await upgradedClient(listener.port, accepted, clientFrame(WebSocketOpcode.Binary, new Uint8Array(MAX_MESSAGE_BYTES + 1)));
        expect(await waitUntil(() => texting.server.closes.length + flooding.server.closes.length === 2)).toBe(true);
        expect(texting.server.closes[0][0]).toBe(NetworkCloseReason.MalformedMessage);
        expect(flooding.server.received).toEqual([]);
        for (const each of [talking, texting, flooding]) each.client.socket.destroy();
    });

    test("a visitor behind a proxy on this computer is known by the address the proxy wrote last, and pages from elsewhere can be kept out", async () => {
        const behindProxy = rawClient(listener.port, upgradeText({"X-Forwarded-For": "1.1.1.1, 203.0.113.7"})), direct = rawClient(listener.port, upgradeText());
        expect(await waitUntil(() => accepted.length === 2)).toBe(true);
        expect(accepted.map(({connection}) => connection.clientAddressOrNone).sort()).toEqual(["203.0.113.7", undefined]);
        const choosy = new BunWebSocketServerTransport({hostname: LOOPBACK, allowedOriginsOrNoneForAll: ["https://games.example.test"]}).listen(ANY_FREE_PORT, acceptorInto(accepted));
        const own = rawClient(choosy.port, upgradeText({Origin: "https://Games.example.test"})), foreign = rawClient(choosy.port, upgradeText({Origin: "https://elsewhere.example.test"})), program = rawClient(choosy.port, upgradeText());
        expect(await waitUntil(() => [own, foreign, program].every(client => client.text().includes(HEADERS_END)))).toBe(true);
        expect([own, foreign, program].map(client => client.text().split(" ")[1])).toEqual(["101", "403", "101"]);
        for (const each of [behindProxy, direct, own, foreign, program]) each.socket.destroy();
        choosy.close();
    });

    test("a client that stops reading is cut off instead of missing messages", async () => {
        const slow = await upgradedClient(listener.port, accepted);
        slow.client.socket.pause();
        const message = patterned(LARGE_MESSAGE_BYTES);
        expect(await waitUntil(() => {
            slow.server.connection.send(message);
            return slow.server.closes.length > 0;
        })).toBe(true);
        expect(slow.server.closes).toEqual([[NetworkCloseReason.TransportError, `the other side reads too slowly: more than ${MAX_UNSENT_BYTES} bytes wait to be sent to it`]]);
        slow.client.socket.destroy();
    });

    test("a server that also answers other requests hands its upgrades over, and closing them leaves the server up", async () => {
        const upgrades = new BunWebSocketUpgrades(LIMITS);
        const server = Bun.serve({
            port: ANY_FREE_PORT,
            hostname: LOOPBACK,
            fetch: (request, upgrading) => new URL(request.url).pathname === SOCKET_PATH ? upgrades.accept(request, upgrading, acceptorInto(accepted)) : new Response(PAGE_TEXT),
            websocket: upgrades.handlers,
        });
        const get = (path: string): string => `GET ${path} HTTP/1.1\r\nHost: ${LOOPBACK}${HEADERS_END}`;
        const socketless = rawClient(server.port!, get(SOCKET_PATH));
        expect(await waitUntil(() => socketless.text().includes(HEADERS_END))).toBe(true);
        expect(socketless.text().startsWith("HTTP/1.1 426 ")).toBe(true);
        const client = await upgradedClient(server.port!, accepted, bytesOf(), SOCKET_PATH);
        upgrades.close();
        expect(await waitUntil(() => client.client.ended())).toBe(true);
        expect(client.server.closes.map(([reason]) => reason)).toEqual([NetworkCloseReason.ClosedLocally]);
        const page = rawClient(server.port!, get("/"));
        expect(await waitUntil(() => page.text().includes(PAGE_TEXT))).toBe(true);
        for (const each of [socketless, client.client, page]) each.socket.destroy();
        void server.stop(true);
    });
});
