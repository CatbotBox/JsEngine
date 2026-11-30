import {spawn, spawnSync} from "child_process";
import type {ChildProcess} from "child_process";
import {join, resolve} from "path";
import {App, createSystems, NetworkRoles} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {NETWORK_SYSTEMS, NetworkClient, NetworkClientState, NetworkCloseReason, WebSocketClientTransport} from "../../src/engine/network";
import {SceneLoader} from "../../src/engine/scene";
import {connectionIdsIn} from "../../src/engine/testing/networkSessions";
import {nodePlatform} from "../../src/hosts/terminal";
import {checkGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {startProject} from "../support/networkServerProject/generated/game";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const FIXTURE_PROJECT = join(__dirname, "..", "support", "networkServerProject");
const PROJECT_WITHOUT_SERVER_TARGET = join(ROOT, "demo", "2d");
const START_SCENE = "scenes/arena.scene.json";
const LOOPBACK_HOSTNAME = "127.0.0.1";
const BUN_EXECUTABLE_ON_PATH = "bun";
const ANY_FREE_PORT = "0";
const FIRST_CONNECTION_ID = 1;
const EXIT_USAGE = 2;
const LISTENING_LINE = /server listening on port (\d+)/;
const SERVER_START_DEADLINE_MS = 30000;
const STEP_DEADLINE_MS = 5000;
const STEP_PAUSE_MS = 5;
const WINDOWS_PLATFORM = "win32";
const TERMINATE_SIGNAL = "SIGTERM";
const LINE_BREAK = "\n";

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

function cliArguments(...args: string[]): string[] {
    return [CLI, "run", ...args];
}

function killProcessTree(child: ChildProcess): void {
    const pid = child.pid;
    if (pid === undefined) return;
    try {
        if (process.platform === WINDOWS_PLATFORM) spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {stdio: "ignore"});
        else process.kill(-pid, TERMINATE_SIGNAL);
    } catch {
        child.kill();
    }
}

function listeningPort(child: ChildProcess): Promise<number | undefined> {
    return new Promise(resolve => {
        let output = "";
        const deadline = setTimeout(() => resolve(undefined), SERVER_START_DEADLINE_MS);
        child.stdout!.on("data", (chunk: Buffer) => {
            output += chunk.toString();
            const match = LISTENING_LINE.exec(output);
            if (match === null) return;
            clearTimeout(deadline);
            resolve(Number(match[1]));
        });
        child.on("exit", () => {
            clearTimeout(deadline);
            resolve(undefined);
        });
    });
}

async function stepUntil(world: World, done: () => boolean): Promise<boolean> {
    const deadlineMs = performance.now() + STEP_DEADLINE_MS;
    for (;;) {
        world.step();
        if (done()) return true;
        if (performance.now() > deadlineMs) return false;
        await delay(STEP_PAUSE_MS);
    }
}

function checkFixtureIsGenerated(): void {
    const outdated = checkGeneratedFiles(FIXTURE_PROJECT).files.filter(file => file.state !== "upToDate").map(file => file.path);
    const label = "the fixture's generated files are current";
    expect(outdated.length === 0, outdated.length === 0 ? label : `${label} (regenerate with bun src/toolchain/cli.ts generate --project tests/support/networkServerProject): ${outdated.join(", ")}`);
}

function checkUsageErrors(): void {
    const withoutTarget = spawnSync(bunExecutable(), cliArguments("--target", "server", "--project", PROJECT_WITHOUT_SERVER_TARGET), {cwd: ROOT, encoding: "utf8"});
    expect(withoutTarget.status === EXIT_USAGE && withoutTarget.stderr.includes("does not declare the server target"),
        `run --target server on a project without targets.server is a usage error (${withoutTarget.status}: ${withoutTarget.stderr.trim()})`);
    const portOnTerminal = spawnSync(bunExecutable(), cliArguments("--target", "terminal", "--project", FIXTURE_PROJECT, "--port", ANY_FREE_PORT), {cwd: ROOT, encoding: "utf8"});
    expect(portOnTerminal.status === EXIT_USAGE && portOnTerminal.stderr.includes("--port applies to --target server only"),
        `--port is refused for --target terminal (${portOnTerminal.status}: ${portOnTerminal.stderr.trim()})`);
}

async function checkClientSession(port: number): Promise<void> {
    const platform = nodePlatform();
    const world = new App({platform}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
    await startProject(world, {directory: FIXTURE_PROJECT, networkRoles: NetworkRoles.Client});
    const client = world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
    client.connect(`ws://${LOOPBACK_HOSTNAME}:${port}`);

    const connected = await stepUntil(world, () => client.state === NetworkClientState.Connected || client.state === NetworkClientState.Disconnected);
    expect(connected && client.state === NetworkClientState.Connected, `the client connects (${client.state}${client.closeDetail ? ": " + client.closeDetail : ""})`);
    if (client.state !== NetworkClientState.Connected) return;
    expect(client.connectionId === FIRST_CONNECTION_ID, `the server gives the first client connection id ${FIRST_CONNECTION_ID} (got ${client.connectionId})`);
    await stepUntil(world, () => connectionIdsIn(world).length > 0);
    const ids = connectionIdsIn(world);
    expect(ids.length === 1 && ids[0] === FIRST_CONNECTION_ID, `the client world holds one NetworkConnection entity with that id (${ids.join(", ")})`);
    const activePath = world.resources.tryGet(SceneLoader)?.active()?.path;
    expect(activePath === START_SCENE, `the active scene is the server's start scene ${START_SCENE} (got ${activePath})`);

    client.disconnect();
    const disconnected = await stepUntil(world, () => client.state === NetworkClientState.Disconnected && connectionIdsIn(world).length === 0);
    expect(disconnected && client.closeReason === NetworkCloseReason.ClosedLocally, `disconnecting leaves the client disconnected without a connection entity (${client.state}, ${client.closeReason})`);
    world.stop();
}

async function main(): Promise<void> {
    log(`runtime: ${runtimeName()}`);
    checkFixtureIsGenerated();
    checkUsageErrors();
    const child = spawn(bunExecutable(), cliArguments("--target", "server", "--project", FIXTURE_PROJECT, "--port", ANY_FREE_PORT), {
        cwd: ROOT,
        stdio: ["ignore", "pipe", "inherit"],
        detached: process.platform !== WINDOWS_PLATFORM,
    });
    try {
        const port = await listeningPort(child);
        expect(port !== undefined && port > 0, `jsengine run --target server prints the port it listens on (${port})`);
        if (port !== undefined) await checkClientSession(port);
    } finally {
        killProcessTree(child);
    }

    if (failures > 0) {
        console.error(`${failures} network server integration failures`);
        process.exit(1);
    }
    log("network server integration test OK");
    process.exit(0);
}

void main();
