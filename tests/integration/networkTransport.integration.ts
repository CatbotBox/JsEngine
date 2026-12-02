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

const ECHO_SERVER_SCRIPT = join(__dirname, "..", "support", "networkEchoServer.ts");
const LOOPBACK_HOSTNAME = "127.0.0.1";
const BUN_EXECUTABLE_ON_PATH = "bun";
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
const LINE_BREAK = "\n";
const MS_DECIMALS = 3;
const CLIENT_LINK_SETTINGS: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: PING_INTERVAL_MS};

function log(message: string) {
    process.stdout.write(message + LINE_BREAK);
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function runtimeName(): string {
    return typeof Bun !== "undefined" ? `bun ${Bun.version}` : `node ${process.version}`;
}

function bunExecutable(): string {
    return typeof Bun !== "undefined" ? process.execPath : BUN_EXECUTABLE_ON_PATH;
}

function delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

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

function startEchoServer(child: ChildProcess): Promise<number | undefined> {
    return new Promise(resolve => {
        let output = "";
        const deadline = setTimeout(() => resolve(undefined), SERVER_START_DEADLINE_MS);
        child.stdout!.on("data", (chunk: Buffer) => {
            output += chunk.toString();
            const lineEnd = output.indexOf(LINE_BREAK);
            if (lineEnd < 0) return;
            clearTimeout(deadline);
            resolve(Number(output.slice(0, lineEnd).trim()));
        });
        child.on("exit", () => resolve(undefined));
    });
}

async function pollLink(link: NetworkLink, received: Uint8Array[], done: () => boolean): Promise<boolean> {
    const deadlineMs = performance.now() + STEP_DEADLINE_MS;
    for (;;) {
        link.update();
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) received.push(payload);
        if (done()) return true;
        if (performance.now() > deadlineMs) return false;
        await delay(POLL_INTERVAL_MS);
    }
}

function socketOpened(socket: WebSocket): Promise<boolean> {
    return new Promise(resolve => {
        const deadline = setTimeout(() => resolve(false), STEP_DEADLINE_MS);
        socket.addEventListener("open", () => {
            clearTimeout(deadline);
            resolve(true);
        });
        socket.addEventListener("close", () => {
            clearTimeout(deadline);
            resolve(false);
        });
    });
}

function socketCloseCode(socket: WebSocket): Promise<number | undefined> {
    return new Promise(resolve => {
        const deadline = setTimeout(() => resolve(undefined), STEP_DEADLINE_MS);
        socket.addEventListener("close", event => {
            clearTimeout(deadline);
            resolve(event.code);
        });
    });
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

async function checkPerMessageDeflate(port: number): Promise<void> {
    const socket = new WebSocket(urlOf(port));
    const opened = await socketOpened(socket);
    expect(opened && socket.extensions.includes(PER_MESSAGE_DEFLATE_EXTENSION), `a raw WebSocket negotiates ${PER_MESSAGE_DEFLATE_EXTENSION} ("${socket.extensions}")`);
    socket.close();
}

async function checkOversizedMessage(port: number): Promise<void> {
    const socket = new WebSocket(urlOf(port));
    socket.binaryType = ARRAY_BUFFER_BINARY_TYPE;
    const closeCode = socketCloseCode(socket);
    const opened = await socketOpened(socket);
    if (opened) socket.send(new Uint8Array(DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes + 1));
    const code = await closeCode;
    expect(code === WEBSOCKET_MESSAGE_TOO_BIG_CODE, `a raw WebSocket sending more than ${DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes} bytes is closed with ${WEBSOCKET_MESSAGE_TOO_BIG_CODE} (got ${code})`);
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
    log(`runtime: ${runtimeName()}`);
    const child = spawn(bunExecutable(), [ECHO_SERVER_SCRIPT, LOOPBACK_HOSTNAME], {stdio: ["ignore", "pipe", "inherit"]});
    try {
        const port = await startEchoServer(child);
        expect(port !== undefined, `the bun echo server listens (port ${port})`);
        if (port !== undefined) {
            const link = await checkEchoLink(port);
            await checkPerMessageDeflate(port);
            await checkOversizedMessage(port);
            await checkServerKilled(child, link);
            await checkRefused(port);
        }
    } finally {
        child.kill();
    }

    if (failures > 0) {
        console.error(`${failures} network transport integration failures`);
        process.exit(1);
    }
    log("network transport integration test OK");
    process.exit(0);
}

void main();
