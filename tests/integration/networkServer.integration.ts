import {spawn} from "child_process";
import {join, resolve} from "path";
import {App, createSystems, NetworkRoles} from "../../src/engine/core";
import {NETWORK_SYSTEMS, NetworkClient, NetworkClientState, NetworkCloseReason, WebSocketClientTransport} from "../../src/engine/network";
import {SceneLoader} from "../../src/engine/scene";
import {connectionIdsIn} from "../../src/engine/testing/networkSessions";
import {nodePlatform} from "../../src/hosts/terminal";
import {checkGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {startProject} from "../support/networkServerProject/generated/game";
import {bunExecutable, HAS_PROCESS_GROUPS, killProcessGroup, printedPort} from "../support/childServers";
import {expect, finishTest} from "../support/integrationReport";
import {waiterWithin} from "../support/waiting";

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

function checkFixtureIsGenerated(): void {
    const outdated = checkGeneratedFiles(FIXTURE_PROJECT).files.filter(file => file.state !== "upToDate").map(file => file.path);
    const label = "the fixture's generated files are current";
    expect(outdated.length === 0, outdated.length === 0 ? label : `${label} (regenerate with bun src/toolchain/cli.ts generate --project tests/support/networkServerProject): ${outdated.join(", ")}`);
}

async function checkClientSession(port: number): Promise<void> {
    const platform = nodePlatform();
    const world = new App({platform}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
    await startProject(world, {directory: FIXTURE_PROJECT, networkRoles: NetworkRoles.Client});
    const client = world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
    client.connect(`ws://${LOOPBACK_HOSTNAME}:${port}`);

    const stepUntil = waiterWithin(STEP_DEADLINE_MS, {step: () => world.step(), pollIntervalMs: STEP_PAUSE_MS});
    const connected = await stepUntil(() => client.state === NetworkClientState.Connected || client.state === NetworkClientState.Disconnected);
    expect(connected && client.state === NetworkClientState.Connected, `the client connects (${client.state}${client.closeDetail ? ": " + client.closeDetail : ""})`);
    if (client.state !== NetworkClientState.Connected) return;
    expect(client.connectionId === FIRST_CONNECTION_ID, `the server gives the first client connection id ${FIRST_CONNECTION_ID} (got ${client.connectionId})`);
    await stepUntil(() => connectionIdsIn(world).length > 0);
    const ids = connectionIdsIn(world);
    expect(ids.length === 1 && ids[0] === FIRST_CONNECTION_ID, `the client world holds one NetworkConnection entity with that id (${ids.join(", ")})`);
    const activePath = world.resources.tryGet(SceneLoader)?.active()?.path;
    expect(activePath === START_SCENE, `the active scene is the server's start scene ${START_SCENE} (got ${activePath})`);

    client.disconnect();
    const disconnected = await stepUntil(() => client.state === NetworkClientState.Disconnected && connectionIdsIn(world).length === 0);
    expect(disconnected && client.closeReason === NetworkCloseReason.ClosedLocally, `disconnecting leaves the client disconnected without a connection entity (${client.state}, ${client.closeReason})`);
    world.stop();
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
        if (port !== undefined) await checkClientSession(port);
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
