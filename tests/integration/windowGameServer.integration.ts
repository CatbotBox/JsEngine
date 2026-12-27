import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {createServer} from "net";
import {join, resolve} from "path";
import {WindowGameServer} from "../../src/editor/desktop/windowGameServer";
import type {GameServerProcess} from "../../src/editor/desktop/windowGameServer";
import {HAS_PROCESS_GROUPS, isRunning, nodeCommandFor} from "../support/childServers";
import type {Command} from "../support/childServers";
import {expect, finishTest, log, skipPart} from "../support/integrationReport";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {waitUntil} from "../support/waiting";

const ROOT = resolve(__dirname, "..", "..");
const SERVER_SCRIPT = join(ROOT, "demo", "tanks", "generated", "main.hosted-server.ts");
const TANKS_FOLDER = join(ROOT, "demo", "tanks");
const BUNDLE_FOLDER_PREFIX = "jsengine-window-game-server-";
const ANY_FREE_PORT = 0;
const WAIT_MS = 20_000;
const STOP_GRACE_MS = 1500;
const STOP_MARGIN_MS = 3000;
const PORT_IN_USE = /^port \d+ is already in use/;
const CLEAN_CLOSE_CODES: readonly number[] = [1000, 1005];

const children: ChildProcess[] = [];

function startServerProcess([executable, ...args]: Command): GameServerProcess {
    const child = spawn(executable, args, {cwd: ROOT, stdio: ["ignore", "inherit", "inherit", "ipc"]});
    children.push(child);
    return {
        send: request => void child.send(request),
        kill: () => void child.kill("SIGKILL"),
        onReport: listener => void child.on("message", listener),
        onExit: listener => void child.on("exit", listener),
    };
}

function latestProcessId(): number {
    return children[children.length - 1].pid!;
}

function canListenOn(port: number): Promise<boolean> {
    return new Promise(settle => {
        const probe = createServer();
        probe.on("error", () => settle(false));
        probe.listen(port, () => probe.close(() => settle(true)));
    });
}

async function failureOf(promise: Promise<unknown>): Promise<string> {
    return await promise.then(() => "(no error)", (error: Error) => error.message);
}

function connected(port: number): Promise<WebSocket> {
    return new Promise((settle, fail) => {
        const socket = new WebSocket(`ws://127.0.0.1:${port}`);
        socket.onopen = () => settle(socket);
        socket.onerror = () => fail(new Error(`nothing answers on port ${port}`));
    });
}

async function expectEnded(processId: number, port: number, how: string): Promise<void> {
    expect(await waitUntil(() => !isRunning(processId), WAIT_MS), `${how}: the server process is gone`);
    expect(await waitUntil(() => canListenOn(port), WAIT_MS), `${how}: port ${port} is free again`);
}

async function main(command: Command): Promise<void> {
    const newServer = (): WindowGameServer => new WindowGameServer({dataDirectory: TANKS_FOLDER, stopGraceMs: STOP_GRACE_MS, startProcess: () => startServerProcess(command)});
    const server = newServer();
    expect(children.length === 0, "no process starts before the player hosts");

    const first = await server.start(ANY_FREE_PORT), firstProcess = latestProcessId();
    log(`     listening on port ${first.port}, ${first.lanAddresses.length} address(es) for friends`);
    const player = await connected(first.port);
    const closed = new Promise<CloseEvent>(settle => player.onclose = settle);
    expect(true, "a player reaches the hosted server");

    const secondWindow = newServer(), refusal = await failureOf(secondWindow.start(first.port));
    expect(PORT_IN_USE.test(refusal), `a second window reads why it can't host on that port: "${refusal}"`);
    expect(!secondWindow.isRunning && await waitUntil(() => !isRunning(latestProcessId()), WAIT_MS), "the second window's refused server is gone");

    await server.stop();
    expect(CLEAN_CLOSE_CODES.includes((await closed).code), "a stop closes the players' connections instead of dropping them");
    await expectEnded(firstProcess, first.port, "a stop");

    const beforeCrash = await server.start(first.port), crashing = latestProcessId();
    expect(beforeCrash.port === first.port, "the same port can be hosted again");
    process.kill(crashing, "SIGKILL");
    expect(await waitUntil(() => !server.isRunning, WAIT_MS), "the window notices a killed server");
    await expectEnded(crashing, first.port, "a kill");

    const replaced = await server.start(first.port), replacedProcess = latestProcessId(), replacing = await server.start(first.port);
    expect(replacing.port === first.port && replacing.id !== replaced.id && !isRunning(replacedProcess), "a second start replaces the first server on the same port");

    if (!HAS_PROCESS_GROUPS) skipPart("a server that hangs", "this system has no signal to pause a process");
    else {
        const hanging = latestProcessId(), asked = performance.now();
        process.kill(hanging, "SIGSTOP");
        await server.stop();
        const tookMs = performance.now() - asked;
        expect(tookMs >= STOP_GRACE_MS && tookMs < STOP_GRACE_MS + STOP_MARGIN_MS, `a server that hangs is killed after the grace (${Math.round(tookMs)} ms)`);
        await expectEnded(hanging, first.port, "a hang");
    }
    await server.stop();
    finishTest("window game server");
}

process.on("exit", () => children.forEach(child => child.kill("SIGKILL")));
void inTemporaryFolder(BUNDLE_FOLDER_PREFIX, folder => main(process.versions.bun === undefined ? nodeCommandFor(SERVER_SCRIPT, folder) : [process.execPath, SERVER_SCRIPT]));
