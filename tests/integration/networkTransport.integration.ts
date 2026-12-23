import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {join} from "path";
import {
    DEFAULT_NETWORK_LINK_SETTINGS,
    WEBSOCKET_MESSAGE_TOO_BIG_CODE,
    NetworkCloseReason,
    NetworkLink,
    NetworkLinkState,
    WebSocketClientTransport,
} from "../../src/engine/network";
import type {NetworkLinkSettings} from "../../src/engine/network";
import {bunExecutable, printedPort} from "../support/childServers";
import {expect, finishTest} from "../support/integrationReport";
import {waitUntil} from "../support/waiting";

const ECHO_SERVER_SCRIPT = join(__dirname, "..", "support", "networkEchoServer.ts");
const LOOPBACK_HOSTNAME = "127.0.0.1";
const PING_INTERVAL_MS = 50;
const POLL_INTERVAL_MS = 5;
const SERVER_START_DEADLINE_MS = 15000;
const STEP_DEADLINE_MS = 5000;
const LARGE_PAYLOAD_BYTES = 102400;
const SMALL_PAYLOAD: readonly number[] = [1, 2, 3];
const LAST_PAYLOAD: readonly number[] = [4, 5];
const PATTERN_MULTIPLIER = 31;
const BYTE_MASK = 0xFF;
const PER_MESSAGE_DEFLATE_EXTENSION = "permessage-deflate";
const ARRAY_BUFFER_BINARY_TYPE = "arraybuffer";
const PORT_LINE = /^(\d+)\r?\n/;
const MS_DECIMALS = 3;
const CLIENT_LINK_SETTINGS: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: PING_INTERVAL_MS};

function urlOf(port: number): string {
    return `ws://${LOOPBACK_HOSTNAME}:${port}`;
}

function patternedBytes(length: number): Uint8Array {
    const bytes = new Uint8Array(length);
    for (let index = 0; index < length; index++) bytes[index] = (index * PATTERN_MULTIPLIER) & BYTE_MASK;
    return bytes;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    return a.length === b.length && a.every((value, index) => value === b[index]);
}

function pollLink(link: NetworkLink, received: Uint8Array[], done: () => boolean): Promise<boolean> {
    const step = () => {
        link.update();
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) received.push(payload);
    };
    return waitUntil(done, STEP_DEADLINE_MS, {step, pollIntervalMs: POLL_INTERVAL_MS});
}

async function rawSocketTo(port: number): Promise<WebSocket> {
    const socket = new WebSocket(urlOf(port));
    socket.binaryType = ARRAY_BUFFER_BINARY_TYPE;
    await waitUntil(() => socket.readyState !== WebSocket.CONNECTING, STEP_DEADLINE_MS, {pollIntervalMs: POLL_INTERVAL_MS});
    return socket;
}

async function checkEchoLink(port: number): Promise<NetworkLink> {
    const link = new NetworkLink(() => performance.now(), CLIENT_LINK_SETTINGS);
    link.connect(new WebSocketClientTransport(WebSocket), urlOf(port));
    const received: Uint8Array[] = [];
    const opened = await pollLink(link, received, () => link.state !== NetworkLinkState.Connecting);
    expect(opened && link.state === NetworkLinkState.Open, `the link opens (${link.state}${link.closeDetail ? ": " + link.closeDetail : ""})`);
    if (link.state !== NetworkLinkState.Open) return link;

    const sent = [new Uint8Array(SMALL_PAYLOAD), patternedBytes(LARGE_PAYLOAD_BYTES), new Uint8Array(LAST_PAYLOAD)];
    for (const payload of sent) link.send(payload);
    await pollLink(link, received, () => received.length >= sent.length || link.state === NetworkLinkState.Closed);
    expect(received.length === sent.length && sent.every((payload, index) => sameBytes(payload, received[index])),
        `three payloads, one of ${LARGE_PAYLOAD_BYTES} bytes, echo back identical and in order (${received.map(payload => payload.length).join(", ")} bytes)`);

    await pollLink(link, received, () => Number.isFinite(link.roundTripMs) || link.state === NetworkLinkState.Closed);
    expect(Number.isFinite(link.roundTripMs) && link.roundTripMs > 0, `the round trip is measured (${link.roundTripMs.toFixed(MS_DECIMALS)} ms)`);
    return link;
}

async function checkRawSocket(port: number): Promise<void> {
    const socket = await rawSocketTo(port);
    expect(socket.readyState === WebSocket.OPEN && socket.extensions.includes(PER_MESSAGE_DEFLATE_EXTENSION), `a raw WebSocket negotiates ${PER_MESSAGE_DEFLATE_EXTENSION} ("${socket.extensions}")`);
    let closeCode: number | undefined;
    socket.addEventListener("close", event => closeCode = event.code);
    socket.send(new Uint8Array(DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes + 1));
    await waitUntil(() => closeCode !== undefined, STEP_DEADLINE_MS, {pollIntervalMs: POLL_INTERVAL_MS});
    expect(closeCode === WEBSOCKET_MESSAGE_TOO_BIG_CODE, `a raw WebSocket sending more than ${DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes} bytes is closed with ${WEBSOCKET_MESSAGE_TOO_BIG_CODE} (got ${closeCode})`);
}

async function checkServerKilled(child: ChildProcess, link: NetworkLink): Promise<void> {
    child.kill();
    await pollLink(link, [], () => link.state === NetworkLinkState.Closed);
    const reason = link.closeReason;
    expect(reason === NetworkCloseReason.ClosedByPeer || reason === NetworkCloseReason.TransportError,
        `the link closes when the server process dies (${reason}: ${link.closeDetail})`);
}

async function checkRefused(port: number): Promise<void> {
    const link = new NetworkLink(() => performance.now(), CLIENT_LINK_SETTINGS);
    link.connect(new WebSocketClientTransport(WebSocket), urlOf(port));
    await pollLink(link, [], () => link.state === NetworkLinkState.Closed);
    expect(link.closeReason === NetworkCloseReason.Refused, `connecting to a port nothing listens on is refused (${link.closeReason}: ${link.closeDetail})`);
}

async function main(): Promise<void> {
    const child = spawn(bunExecutable(), [ECHO_SERVER_SCRIPT, LOOPBACK_HOSTNAME], {stdio: ["ignore", "pipe", "inherit"]});
    try {
        const port = await printedPort(child, PORT_LINE, SERVER_START_DEADLINE_MS);
        expect(port !== undefined, `the bun echo server listens (port ${port})`);
        if (port !== undefined) {
            const link = await checkEchoLink(port);
            await checkRawSocket(port);
            await checkServerKilled(child, link);
            await checkRefused(port);
        }
    } finally {
        child.kill();
    }
    finishTest("network transport integration test");
}

void main();
