import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {connect} from "net";
import {join, resolve} from "path";
import {gzipSync} from "zlib";
import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {GhostOwner, NetworkClientState, NetworkCloseReason, PredictedGhost} from "../../src/engine/network";
import {LocalPosition} from "../../src/engine/translation";
import {gzipPartPath, HostedServerReach, isHostedGameServerReport, isHostedGameServerSignOfLife, lanIpv4Addresses} from "../../src/hosts/server";
import type {HostedGameServerReport, HostedGameServerRequest} from "../../src/hosts/server";
import {buildGameServers} from "../../src/toolchain/build/gameServerBuild";
import {gameServerScriptIn, matchServersOf} from "../../src/toolchain/build/gameServerScripts";
import {isAlive, NO_PLAYER, Tank} from "../../demo/tanks/scripts/components";
import {bunExecutable, isRunning} from "../support/childServers";
import {TANKS_PROJECT} from "../support/demoProjects";
import {expect, finishTest, log, NETWORK_WARNINGS, recordConsole, skipPart, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {waiterWithin, waitUntil} from "../support/waiting";
import {WebSocketPlayer} from "../support/webSocketPlayer";

const ROOT = resolve(__dirname, "..", "..");
const PARENT_SCRIPT = join(ROOT, "tests", "support", "matchServerParent.ts");
const TANKS_FOLDER = join(ROOT, "demo", "tanks");
const GAME = "tanks";
const SOUNDS_FOLDER = "sounds";
const SOUND_EXTENSION = ".wav";
const ONLY_PART = 0;
const FOLDER_PREFIX = "jsengine-match-process-";
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const ONLY_THE_PATH = {PATH: process.env.PATH};
const WAIT_MS = 20_000;
const STEP_PAUSE_MS = 15;
const PLAYED_MS = 5_000;
const CONNECT_DEADLINE_MS = 3_000;
const LEAST_DRIVEN_UNITS = 1;
const STOPPED_EXIT_CODE = 0;
const CLEAN_CLOSE_CODE = 1000;
const TWO_PLAYERS = 2;
const BYTES_PER_MB = 1024 * 1024;
const LEAST_MEMORY_MB = 20;
const MOST_MEMORY_MB = 512;
const PARENT_LINE = /process (\d+) listens on port (\d+)/;

recordConsole({forbiddenWarnings: NETWORK_WARNINGS});

interface Listening {
    readonly port: number;
    readonly lanAddresses: readonly string[];
}

interface SeenTank {
    readonly owner: number;
    readonly x: number;
    readonly y: number;
    readonly predicted: boolean;
}

interface OwnedServer {
    readonly processId: number;
    readonly port: number;
}

const children = new Set<ChildProcess>();

function writeSoundsAsParts(folder: string): void {
    for (const name of readdirSync(folder).filter(each => each.endsWith(SOUND_EXTENSION))) {
        const path = join(folder, name);
        writeFileSync(gzipPartPath(path, ONLY_PART), gzipSync(readFileSync(path)));
        rmSync(path);
    }
}

function servedGameFolder(site: string): string {
    const game = join(site, GAME);
    mkdirSync(site);
    cpSync(TANKS_FOLDER, game, {recursive: true});
    writeSoundsAsParts(join(game, SOUNDS_FOLDER));
    return game;
}

async function builtServerScript(site: string): Promise<string> {
    const place = matchServersOf(site);
    await buildGameServers(TANKS_FOLDER, place);
    return gameServerScriptIn(place, GAME);
}

class MatchServer {
    public readonly exited: Promise<number | null>;
    private readonly child: ChildProcess;
    private readonly firstReport: Promise<HostedGameServerReport>;

    public constructor(script: string, private readonly directory: string) {
        const child = spawn(bunExecutable(), [script], {env: ONLY_THE_PATH, stdio: ["ignore", "ignore", "inherit", "ipc"]});
        children.add(child);
        this.child = child;
        this.exited = new Promise(settle => child.on("exit", settle));
        this.firstReport = new Promise((settle, fail) => {
            child.on("message", report => isHostedGameServerReport(report) ? settle(report) : fail(new Error(`an unknown report: ${JSON.stringify(report)}`)));
            void this.exited.then(code => fail(new Error(`the server ended while it started (exit ${code})`)));
        });
    }

    public get processId(): number {
        return this.child.pid!;
    }

    public send(request: HostedGameServerRequest): void {
        this.child.send(request);
    }

    public residentBytes(): Promise<number> {
        return new Promise((settle, fail) => {
            this.child.once("message", answer => isHostedGameServerSignOfLife(answer) ? settle(answer.residentBytes) : fail(new Error(`no sign of life: ${JSON.stringify(answer)}`)));
            this.send({kind: "signOfLife"});
        });
    }

    public async listening(): Promise<Listening> {
        this.send({kind: "start", port: ANY_FREE_PORT, directory: this.directory, reach: HostedServerReach.ThisComputer});
        const report = await this.firstReport;
        if (report.kind === "failed") throw new Error(`the server did not start: ${report.reason}`);
        return report;
    }
}

function answersOn(address: string, port: number): Promise<boolean> {
    return new Promise(settle => {
        const socket = connect({host: address, port, timeout: CONNECT_DEADLINE_MS});
        const finish = (answers: boolean): void => {
            socket.destroy();
            settle(answers);
        };
        socket.on("connect", () => finish(true));
        for (const refusal of ["error", "timeout"]) socket.on(refusal, () => finish(false));
    });
}

function tanksSeenIn(world: World): SeenTank[] {
    const seen: SeenTank[] = [];
    const query = new EntityQuery(world, [Tank, GhostOwner, LocalPosition]);
    query.stream({read: {tank: Tank, owner: GhostOwner, position: LocalPosition}, optional: {predicted: PredictedGhost}}).forEach(({tank, owner, position, predicted}) => {
        if (tank.playerNumber !== NO_PLAYER && isAlive(tank)) seen.push({owner: owner.connectionId, x: position.x, y: position.y, predicted: predicted !== undefined});
    });
    query.dispose();
    return seen;
}

function tankOf(viewer: WebSocketPlayer, owner: WebSocketPlayer): SeenTank | undefined {
    return tanksSeenIn(viewer.world).find(tank => tank.owner === owner.client.connectionId);
}

async function checkGame(url: string): Promise<WebSocketPlayer> {
    log("--- two players play on the built server");
    const players = [await WebSocketPlayer.start(TANKS_PROJECT), await WebSocketPlayer.start(TANKS_PROJECT)], [driver, watcher] = players;
    const step = (): void => players.forEach(player => player.step());
    const playUntil = waiterWithin(WAIT_MS, {step, pollIntervalMs: STEP_PAUSE_MS});
    for (const player of players) player.join(url);
    const joined = await playUntil(() => players.every(player => tankOf(player, player)?.predicted === true && tanksSeenIn(player.world).length === TWO_PLAYERS));
    expect(joined, `two players join over WebSocket and see each other's tank (${players.map(({client}) => client.state + (client.closeDetail ?? "")).join(", ")})`);
    if (!joined) return driver;

    const start = tankOf(watcher, driver)!, deadline = performance.now() + PLAYED_MS;
    let farthest = 0;
    driver.hold([Key.W, Key.Space]);
    await playUntil(() => {
        const tank = tankOf(watcher, driver);
        if (tank !== undefined) farthest = Math.max(farthest, Math.hypot(tank.x - start.x, tank.y - start.y));
        return performance.now() > deadline;
    });
    driver.hold([]);
    expect(players.every(({client}) => client.state === NetworkClientState.Connected), `both are still connected after ${PLAYED_MS} ms`);
    expect(farthest > LEAST_DRIVEN_UNITS, `one player sees the other drive on the server (${farthest.toFixed(1)} units)`);

    watcher.leave();
    players.pop();
    const left = await playUntil(() => tanksSeenIn(driver.world).length === players.length);
    expect(left, "a player who leaves is gone from the other one's game");
    return driver;
}

async function checkReach(port: number, lanAddresses: readonly string[]): Promise<void> {
    log("--- only this computer reaches it");
    expect(lanAddresses.length === 0, "it names no address for other devices");
    expect(await answersOn(LOOPBACK, port), `port ${port} answers on ${LOOPBACK}`);
    const addresses = lanIpv4Addresses();
    if (addresses.length === 0) skipPart("the network addresses", "this computer has none");
    for (const address of addresses) expect(!await answersOn(address, port), "it doesn't answer on an address of the local network");
}

async function checkSignOfLife(server: MatchServer): Promise<void> {
    log("--- a sign of life");
    const residentMb = Math.round(await server.residentBytes() / BYTES_PER_MB);
    expect(residentMb > LEAST_MEMORY_MB && residentMb < MOST_MEMORY_MB, `it answers with the memory it uses (${residentMb} MB)`);
}

async function checkStop(server: MatchServer, port: number, player: WebSocketPlayer): Promise<void> {
    log("--- a stop");
    const socket = new WebSocket(`ws://${LOOPBACK}:${port}`), opened = new Promise(settle => socket.onopen = settle), closed = new Promise<CloseEvent>(settle => socket.onclose = settle);
    await opened;
    server.send({kind: "stop"});
    const playUntil = waiterWithin(WAIT_MS, {step: () => player.step(), pollIntervalMs: STEP_PAUSE_MS});
    expect((await closed).code === CLEAN_CLOSE_CODE, `a stop closes the connections instead of dropping them (${(await closed).code})`);
    expect(await server.exited === STOPPED_EXIT_CODE, "the process ends by itself, without an error");
    expect(await playUntil(() => player.client.state === NetworkClientState.Disconnected), "the player's game notices it");
    expect(player.client.closeReason === NetworkCloseReason.ClosedByPeer, `the player's game was told, not cut off (${player.client.closeReason})`);
    expect(!await answersOn(LOOPBACK, port), "the port is free again");
    player.leave();
}

async function startedByParent(parent: ChildProcess): Promise<OwnedServer> {
    let output = "";
    parent.stdout!.on("data", (chunk: Buffer) => output += chunk.toString());
    await waitUntil(() => PARENT_LINE.test(output), WAIT_MS);
    const [, processId, port] = PARENT_LINE.exec(output) ?? [];
    if (processId === undefined) throw new Error(`the parent started no server: ${output}`);
    return {processId: Number(processId), port: Number(port)};
}

async function checkKilledParent(script: string, directory: string): Promise<void> {
    log("--- a killed parent");
    const parent = spawn(bunExecutable(), [PARENT_SCRIPT, script, directory], {env: ONLY_THE_PATH, stdio: ["ignore", "pipe", "inherit"]});
    children.add(parent);
    const {processId, port} = await startedByParent(parent);
    expect(isRunning(processId) && await answersOn(LOOPBACK, port), "a parent has a server running");
    process.kill(parent.pid!, "SIGKILL");
    const ended = await waitUntil(() => !isRunning(processId), WAIT_MS);
    if (!ended) process.kill(processId, "SIGKILL");
    expect(ended, "killing the parent leaves no server");
    expect(!await answersOn(LOOPBACK, port), "its port is free again");
}

async function main(folder: string): Promise<void> {
    const site = join(folder, "site"), directory = servedGameFolder(site), script = await builtServerScript(site);
    const server = new MatchServer(script, directory), {port, lanAddresses} = await server.listening();
    await checkReach(port, lanAddresses);
    const player = await checkGame(`ws://${LOOPBACK}:${port}`);
    await checkSignOfLife(server);
    await checkStop(server, port, player);
    await checkKilledParent(script, directory);
    finishTest("match process");
}

process.on("exit", () => children.forEach(child => child.kill("SIGKILL")));
if (!skippedWithoutProjectBuilds()) void inTemporaryFolder(FOLDER_PREFIX, main);
