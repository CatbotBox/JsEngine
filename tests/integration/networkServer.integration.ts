import {spawn} from "child_process";
import {join, resolve} from "path";
import {App, createSystems, NetworkRoles} from "../../src/engine/core";
import {
    DEFAULT_NETWORK_LINK_SETTINGS,
    NETWORK_PROTOCOL_VERSION,
    NETWORK_SYSTEMS,
    NetworkClient,
    NetworkClientState,
    NetworkCloseReason,
    NetworkLink,
    NetworkLinkState,
    NetworkMessageCodec,
    NetworkMessageKind,
    WebSocketClientTransport,
} from "../../src/engine/network";
import type {NetworkLinkSettings} from "../../src/engine/network";
import {SceneLoader} from "../../src/engine/scene";
import {connectionIdsIn} from "../../src/engine/testing/networkSessions";
import {clientFrame, HEADERS_END, joined as joinedBytes, rawClient, upgradeText} from "../../src/hosts/server/webSocketTestClient";
import type {RawClient} from "../../src/hosts/server/webSocketTestClient";
import {WebSocketOpcode} from "../../src/hosts/server/webSocketFrames";
import {nodePlatform} from "../../src/hosts/terminal";
import {checkGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {startProject} from "../support/networkServerProject/generated/game";
import {bunExecutable, HAS_PROCESS_GROUPS, killProcessGroup, printedPort} from "../support/childServers";
import {expect, finishTest} from "../support/integrationReport";
import {waiterWithin, waitUntil} from "../support/waiting";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const FIXTURE_PROJECT = join(__dirname, "..", "support", "networkServerProject");
const START_SCENE = "scenes/arena.scene.json";
const LOOPBACK_HOSTNAME = "127.0.0.1";
const ANY_FREE_PORT = "0";
const FIRST_CONNECTION_ID = 1;
const LISTENING_LINE = /server listening on port (\d+)/;
const SERVER_START_DEADLINE_MS = 30000;
const STEP_DEADLINE_MS = 5000;
const STEP_PAUSE_MS = 5;
const FREQUENT_PINGS: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: 20};
const LARGE_MESSAGES = 40;
const SMALL_MESSAGES = 5000;
const MESSAGES_AFTER_A_STALL = 610;
const PLAY_AFTER_A_STALL_MS = 500;
const ROUND_TRIP_LIMIT_MS = 1000;
const NO_ROUND_TRIP_MS = 0;
const DATA_FRAME_HEADER = Uint8Array.of(0);
const IGNORED_BY_SERVER = new NetworkMessageCodec().encode({kind: NetworkMessageKind.LoadScene, scenePath: ""});
const LARGEST_IGNORED_BY_SERVER = largestIgnoredByServer();

function largestIgnoredByServer(): Uint8Array {
    const message = new Uint8Array(DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes - DATA_FRAME_HEADER.length);
    message[0] = NetworkMessageKind.Snapshot;
    return message;
}

function checkFixtureIsGenerated(): void {
    const outdated = checkGeneratedFiles(FIXTURE_PROJECT).files.filter(file => file.state !== "upToDate").map(file => file.path);
    const label = "the fixture's generated files are current";
    expect(outdated.length === 0, outdated.length === 0 ? label : `${label} (regenerate with bun src/toolchain/cli.ts generate --project tests/support/networkServerProject): ${outdated.join(", ")}`);
}

function urlOf(port: number): string {
    return `ws://${LOOPBACK_HOSTNAME}:${port}`;
}

async function checkClientSession(port: number): Promise<Uint8Array | undefined> {
    const platform = nodePlatform();
    const world = new App({platform}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
    await startProject(world, {directory: FIXTURE_PROJECT, networkRoles: NetworkRoles.Client});
    const client = world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
    client.connect(urlOf(port));

    const stepUntil = waiterWithin(STEP_DEADLINE_MS, {step: () => world.step(), pollIntervalMs: STEP_PAUSE_MS});
    const connected = await stepUntil(() => client.state === NetworkClientState.Connected || client.state === NetworkClientState.Disconnected);
    expect(connected && client.state === NetworkClientState.Connected, `the client connects (${client.state}${client.closeDetail ? ": " + client.closeDetail : ""})`);
    if (client.state !== NetworkClientState.Connected) return undefined;
    expect(client.connectionId === FIRST_CONNECTION_ID, `the server gives the first client connection id ${FIRST_CONNECTION_ID} (got ${client.connectionId})`);
    await stepUntil(() => connectionIdsIn(world).length > 0);
    const ids = connectionIdsIn(world);
    expect(ids.length === 1 && ids[0] === FIRST_CONNECTION_ID, `the client world holds one NetworkConnection entity with that id (${ids.join(", ")})`);
    const activePath = world.resources.tryGet(SceneLoader)?.active()?.path;
    expect(activePath === START_SCENE, `the active scene is the server's start scene ${START_SCENE} (got ${activePath})`);

    const hello = new NetworkMessageCodec().encode({
        kind: NetworkMessageKind.Hello,
        protocolVersion: NETWORK_PROTOCOL_VERSION,
        replicationHash: client.replicationLayout.hash,
        inputCommandHash: client.inputCommandLayout.hash,
    });
    client.disconnect();
    const disconnected = await stepUntil(() => client.state === NetworkClientState.Disconnected && connectionIdsIn(world).length === 0);
    expect(disconnected && client.closeReason === NetworkCloseReason.ClosedLocally, `disconnecting leaves the client disconnected without a connection entity (${client.state}, ${client.closeReason})`);
    world.stop();
    return hello;
}

function opened(port: number, settings?: NetworkLinkSettings): NetworkLink {
    const link = new NetworkLink(() => performance.now(), settings);
    link.connect(new WebSocketClientTransport(WebSocket), urlOf(port));
    return link;
}

async function joined(port: number, hello: Uint8Array): Promise<NetworkLink> {
    const link = opened(port);
    await waitUntil(() => link.state !== NetworkLinkState.Connecting, STEP_DEADLINE_MS, {pollIntervalMs: STEP_PAUSE_MS});
    link.send(hello);
    const isWelcome = await waitUntil(() => link.receive()?.[0] === NetworkMessageKind.Welcome, STEP_DEADLINE_MS, {pollIntervalMs: STEP_PAUSE_MS});
    expect(isWelcome, `a hand-made client joins (${link.state} ${link.closeDetail})`);
    return link;
}

function dataFrame(message: Uint8Array): Uint8Array {
    return clientFrame(WebSocketOpcode.Binary, joinedBytes(DATA_FRAME_HEADER, message));
}

function floodOf(hello: Uint8Array, message: Uint8Array, count: number): Uint8Array {
    return joinedBytes(dataFrame(hello), ...new Array<Uint8Array>(count).fill(dataFrame(message)));
}

async function flooder(port: number, flood: Uint8Array): Promise<RawClient> {
    const client = rawClient(port, upgradeText());
    if (!await waitUntil(() => client.text().includes(HEADERS_END), STEP_DEADLINE_MS, {pollIntervalMs: STEP_PAUSE_MS})) throw new Error(`the server did not accept a raw client: ${client.text()}`);
    client.socket.write(flood);
    return client;
}

function isDropped({ended, closed}: RawClient): boolean {
    return ended() || closed();
}

async function checkFloods(port: number, hello: Uint8Array): Promise<void> {
    const largeFlood = floodOf(hello, LARGEST_IGNORED_BY_SERVER, LARGE_MESSAGES), smallFlood = floodOf(hello, IGNORED_BY_SERVER, SMALL_MESSAGES);
    const bystander = opened(port, FREQUENT_PINGS), stalled = await joined(port, hello), links = [bystander, stalled];
    let worstRoundTripMs = NO_ROUND_TRIP_MS;
    const stepUntil = waiterWithin(STEP_DEADLINE_MS, {pollIntervalMs: STEP_PAUSE_MS, step: () => {
        for (const link of links) link.update();
        if (Number.isFinite(bystander.roundTripMs)) worstRoundTripMs = Math.max(worstRoundTripMs, bystander.roundTripMs);
    }});
    expect(await stepUntil(() => Number.isFinite(bystander.roundTripMs)), `a bystander measures its round trip (${bystander.roundTripMs} ms)`);
    for (let sent = 0; sent < MESSAGES_AFTER_A_STALL; sent++) stalled.send(IGNORED_BY_SERVER);
    const playedUntilMs = performance.now() + PLAY_AFTER_A_STALL_MS;
    await stepUntil(() => performance.now() >= playedUntilMs);
    expect(stalled.state === NetworkLinkState.Open, `what waited during a stall of ten seconds passes at once (${stalled.state})`);

    const large = await flooder(port, largeFlood);
    expect(await stepUntil(() => isDropped(large)), `a client that sends ${LARGE_MESSAGES} messages of 256 KiB at once is dropped`);
    const small = await flooder(port, smallFlood);
    expect(await stepUntil(() => isDropped(small)), `one that sends ${SMALL_MESSAGES} small ones too`);
    expect(links.every(link => link.state === NetworkLinkState.Open), "the others stay");
    expect(worstRoundTripMs < ROUND_TRIP_LIMIT_MS, `and their round trip stays below ${ROUND_TRIP_LIMIT_MS} ms (at worst ${worstRoundTripMs.toFixed(1)} ms)`);
    for (const link of links) link.close();
    for (const {socket} of [large, small]) socket.destroy();
}

async function checkServer(runtime: string, runtimeArguments: readonly string[]): Promise<void> {
    const child = spawn(bunExecutable(), [CLI, "run", "--target", "server", "--project", FIXTURE_PROJECT, "--port", ANY_FREE_PORT, ...runtimeArguments], {
        cwd: ROOT,
        stdio: ["ignore", "pipe", "inherit"],
        detached: HAS_PROCESS_GROUPS,
    });
    try {
        const port = await printedPort(child, LISTENING_LINE, SERVER_START_DEADLINE_MS);
        expect(port !== undefined && port > 0, `jsengine run --target server prints the port it listens on under ${runtime} (${port})`);
        const helloOrNone = port === undefined ? undefined : await checkClientSession(port);
        if (port !== undefined && helloOrNone !== undefined) await checkFloods(port, helloOrNone);
    } finally {
        killProcessGroup(child);
    }
}

async function main(): Promise<void> {
    checkFixtureIsGenerated();
    await checkServer("bun", []);
    await checkServer("node", ["--node"]);
    finishTest("network server integration test");
}

void main();
