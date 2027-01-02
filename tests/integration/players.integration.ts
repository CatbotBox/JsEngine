import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {readdirSync, readFileSync} from "fs";
import {join, resolve} from "path";
import {App, createSystems, NetworkRoles} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {NETWORK_SYSTEMS, NetworkClient, NetworkClientState, NetworkRejectReason, WebSocketClientTransport} from "../../src/engine/network";
import type {WebSocketConstructor} from "../../src/engine/network";
import {askForMoveCode, moveCharacterHere, playerKeyringOf} from "../../src/engine/players";
import {MemorySaveDataStore, SaveData} from "../../src/engine/saveData";
import {nodePlatform} from "../../src/hosts/terminal";
import {checkGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {bunExecutable, HAS_PROCESS_GROUPS, killProcessGroup, printedPort} from "../support/childServers";
import {expect, finishTest} from "../support/integrationReport";
import {startProject} from "../support/playersProject/generated/game";
import {WAVE} from "../support/playersProject/scripts/visitors";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {waitUntil} from "../support/waiting";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const PROJECT = join(ROOT, "tests", "support", "playersProject");
const WEB_WORKER_MAIN = join(PROJECT, "generated", "main.web-gpu.worker.ts");
const LISTENING_LINE = /server listening on port (\d+)/;
const VISITORS_LINE = /^visitors (.*)$/gm;
const START_MS = 30_000;
const STEP_MS = 8_000;
const STEP_PAUSE_MS = 5;
const JOIN_LIMIT_MS = 1500;
const SOON_MS = 1000;
const REJOIN_MS = 3000;
const OWN_PAGE = "https://games.example.test";
const FOREIGN_PAGE = "https://elsewhere.example.test";
const HOME = "203.0.113.7";
const ELSEWHERE = "198.51.100.1";
const PER_ADDRESS = 3;
const PLACES = 6;
const SAVED_AFTER_MS = 2500;
const KEY_DIGITS = 32;
const FOLDER_PREFIX = "jsengine-players-";
const FLOOD_ADDRESSES = 120;
const FLOOD_OPEN = 200;
const STRANGER_COUNT = 4;

interface Visitor {
    readonly id: number;
    readonly playerId: string;
    readonly isAway: boolean;
    readonly rejoins: number;
}

type Headers = Readonly<Record<string, string>>;

class PlayersServer {
    public output = "";
    public port = 0;
    private child: ChildProcess | undefined;

    public async start(port: number, environment: Headers = {}): Promise<void> {
        this.output = "";
        const child = spawn(bunExecutable(), [CLI, "run", "--target", "server", "--project", PROJECT, "--port", String(port)], {cwd: ROOT, detached: HAS_PROCESS_GROUPS, stdio: ["ignore", "pipe", "pipe"], env: {...process.env, ...environment}});
        for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk: Buffer) => this.output += chunk.toString());
        this.child = child;
        const printed = await printedPort(child, LISTENING_LINE, START_MS);
        if (printed === undefined) throw new Error(`the server did not start: ${this.output}`);
        this.port = printed;
    }

    public get visitors(): readonly Visitor[] {
        const lines = [...this.output.matchAll(VISITORS_LINE)];
        return lines.length === 0 ? [] : JSON.parse(lines[lines.length - 1][1]) as Visitor[];
    }

    public async kill(): Promise<void> {
        const {child} = this;
        if (child === undefined) return;
        this.child = undefined;
        const ended = new Promise<void>(done => child.on("exit", () => done()));
        killProcessGroup(child, "SIGKILL");
        await ended;
    }
}

function socketWith(headers: Headers): WebSocketConstructor {
    return class extends WebSocket {
        public constructor(url: string) {
            super(url, {headers} as unknown as string[]);
        }
    } as unknown as WebSocketConstructor;
}

interface Player {
    readonly world: World;
    readonly client: NetworkClient;
    readonly browser: MemorySaveDataStore;
}

const server = new PlayersServer(), players: Player[] = [];

async function playerWith(headers: Headers = {}, browser = new MemorySaveDataStore()): Promise<Player> {
    const platform = nodePlatform(), world = new App({platform}).createWorld();
    world.resources.insert(await SaveData.open(browser));
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
    const client = world.resources.insert(new NetworkClient(new WebSocketClientTransport(socketWith(headers)), platform.now));
    await startProject(world, {directory: PROJECT, networkRoles: NetworkRoles.Client});
    client.connect(`ws://127.0.0.1:${server.port}`);
    const player = {world, client, browser};
    players.push(player);
    return player;
}

function until(condition: () => boolean, ms: number = STEP_MS): Promise<boolean> {
    return waitUntil(condition, ms, {pollIntervalMs: STEP_PAUSE_MS, step: () => players.forEach(({world}) => world.step())});
}

function isConnected({client}: Player): boolean {
    return client.state === NetworkClientState.Connected;
}

async function leaveAll(): Promise<void> {
    for (const {client} of players) client.disconnect();
    await until(() => players.every(({client}) => client.state === NetworkClientState.Disconnected) && server.visitors.length === 0);
    for (const {world} of players.splice(0)) world.stop();
}

async function checkPlayer(): Promise<void> {
    const first = await playerWith();
    expect(await until(() => isConnected(first) && server.visitors.length === 1), "a player joins a real server and gets a player id");
    const [{playerId}] = server.visitors;
    let waves = 0;
    first.client.receive(WAVE, ({times}) => waves += times);
    first.client.send(WAVE, {times: 3});
    expect(await until(() => waves === 3), "a game message goes to the server and back");
    await server.kill();
    expect(await until(() => first.client.state === NetworkClientState.Reconnecting), "when the server is killed, the page tries to reconnect");
    await server.start(server.port);
    expect(await until(() => isConnected(first) && server.visitors.length === 1, START_MS), "the page is back by itself after the server has started again");
    expect(server.visitors[0]?.playerId === playerId, `and it is the same player (${server.visitors[0]?.playerId} after ${playerId})`);
    await leaveAll();
}

async function checkMove(): Promise<void> {
    const old = await playerWith(), phone = await playerWith();
    await until(() => isConnected(old) && isConnected(phone) && server.visitors.length === 2);
    const [{playerId}] = server.visitors;
    askForMoveCode(old.world);
    await until(() => playerKeyringOf(old.world).moveCode !== undefined);
    moveCharacterHere(phone.world, playerKeyringOf(old.world).moveCode ?? "");
    expect(await until(() => old.client.rejectReason === NetworkRejectReason.PlayerMoved && isConnected(phone)), "a move code moves the character while both devices are connected");
    await until(() => server.visitors.length === 1);
    expect(server.visitors.length === 1 && server.visitors[0].playerId === playerId, "one character remains, with its player id");
    expect(!server.output.includes(JSON.parse(phone.browser.texts.get("playerKey") ?? "{}").data?.key ?? "no key"), "the server printed no key");
    await leaveAll();
}

async function checkAddresses(): Promise<void> {
    const home = {"X-Forwarded-For": HOME}, crowd: Player[] = [];
    for (let i = 0; i < PER_ADDRESS; i++) crowd.push(await playerWith(home));
    await until(() => crowd.every(isConnected));
    const refused = await playerWith(home), elsewhere = await playerWith({"X-Forwarded-For": `${HOME}, ${ELSEWHERE}`});
    expect(await until(() => refused.client.rejectReason === NetworkRejectReason.TooManyFromHere && isConnected(elsewhere)), `one address behind a proxy gets ${PER_ADDRESS} connections, and a written address before the proxy's own changes nothing`);
    for (let i = server.visitors.length; i < PLACES; i++) await playerWith();
    await until(() => server.visitors.length === PLACES);
    const late = await playerWith();
    expect(await until(() => late.client.rejectReason === NetworkRejectReason.ServerFull), `a full server says so (${late.client.closeDetail})`);
    await leaveAll();
}

async function checkHalfOpen(): Promise<void> {
    const silent = Array.from({length: 50}, () => new WebSocket(`ws://127.0.0.1:${server.port}`));
    await until(() => silent.every(({readyState}) => readyState === WebSocket.OPEN));
    const player = await playerWith();
    expect(await until(() => isConnected(player), SOON_MS * 2), "fifty silent connections keep nobody out");
    expect(await until(() => silent.every(({readyState}) => readyState === WebSocket.CLOSED), JOIN_LIMIT_MS + STEP_MS), "and the server closes them after their time");
    const broken = [new Uint8Array(0), new Uint8Array([0]), new Uint8Array([0, 1, 8, 0]), new Uint8Array(300_000), crypto.getRandomValues(new Uint8Array(2000))].map(bytes => {
        const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
        socket.onopen = () => socket.send(bytes);
        return socket;
    });
    await until(() => broken.every(({readyState}) => readyState === WebSocket.CLOSED), JOIN_LIMIT_MS + STEP_MS);
    expect(broken.every(({readyState}) => readyState === WebSocket.CLOSED) && isConnected(player), "broken and oversized first messages end only their own connections");
    await leaveAll();
}

async function checkSavedKeys(folder: string): Promise<void> {
    const environment = {JSENGINE_SAVED_WORLD: folder};
    await server.kill();
    await server.start(0, environment);
    const old = await playerWith(), phone = await playerWith();
    await until(() => isConnected(old) && isConnected(phone) && server.visitors.length === 2);
    const playerId = server.visitors[0].playerId;
    askForMoveCode(old.world);
    await until(() => playerKeyringOf(old.world).moveCode !== undefined);
    moveCharacterHere(phone.world, playerKeyringOf(old.world).moveCode ?? "");
    await until(() => old.client.rejectReason === NetworkRejectReason.PlayerMoved && isConnected(phone));
    await until(() => false, SAVED_AFTER_MS);
    const {port} = server;
    await server.kill();
    await server.start(port, environment);
    expect(await until(() => isConnected(phone) && server.visitors.length === 1, START_MS) && server.visitors[0].playerId === playerId, "a moved character is still on the new device after the server was killed");
    old.client.reconnect();
    expect(await until(() => old.client.rejectReason === NetworkRejectReason.PlayerMoved && old.client.state === NetworkClientState.Disconnected), "and the old device stays out");
    const keys = [old, phone].map(({browser}) => (JSON.parse(browser.texts.get("playerKey")!) as {data: {key: string}}).data.key), files = readdirSync(folder).filter(name => name.startsWith("world.")).map(name => readFileSync(join(folder, name), "latin1")).join("");
    expect(files.includes(playerId) && keys.every(key => key.length === KEY_DIGITS && !files.includes(key)), "the world's file has the player id and no key");
    await leaveAll();
    await server.kill();
}

async function checkOrigins(): Promise<void> {
    await server.kill();
    await server.start(0, {JSENGINE_ALLOWED_ORIGINS: OWN_PAGE});
    const own = await playerWith({Origin: OWN_PAGE}), foreign = await playerWith({Origin: FOREIGN_PAGE}), withoutPage = await playerWith();
    expect(await until(() => isConnected(own) && isConnected(withoutPage) && foreign.client.state === NetworkClientState.Disconnected && server.visitors.length === 2), "with JSENGINE_ALLOWED_ORIGINS only its own page and programs without a page may connect");
    await leaveAll();
}

async function checkWaiting(): Promise<void> {
    const player = await playerWith();
    await until(() => isConnected(player) && server.visitors.length === 1);
    const [{playerId}] = server.visitors;
    players.splice(players.indexOf(player), 1);
    (player.client as unknown as {link: {connection: {socket: {close(): void}}}}).link.connection.socket.close();
    expect(await until(() => server.visitors[0]?.isAway === true), "a player whose page is gone is away");
    const startedMs = performance.now();
    expect(await until(() => server.visitors.length === 0, REJOIN_MS + STEP_MS) && performance.now() - startedMs > REJOIN_MS - SOON_MS, "and leaves after the time of the setting");
    const back = await playerWith({}, player.browser);
    expect(await until(() => server.visitors[0]?.playerId === playerId) && isConnected(back), "opening the page again brings the same player");
    await leaveAll();
}

function checkFixture(): void {
    const outdated = checkGeneratedFiles(PROJECT).files.filter(file => file.state !== "upToDate").map(file => file.path);
    expect(outdated.length === 0, `the fixture's generated files are current (else: bun src/toolchain/cli.ts generate --project tests/support/playersProject)${outdated.join(", ")}`);
    expect(readFileSync(WEB_WORKER_MAIN, "utf8").includes("installSaveData"), "a game with PlayerSettings keeps its key in the browser");
}

async function checkJoinFlood(): Promise<void> {
    const flood: WebSocket[] = [];
    for (let address = 0; address < FLOOD_ADDRESSES; address++) {
        const from = socketWith({"X-Forwarded-For": `198.51.100.${address}`}) as unknown as {new (url: string): WebSocket};
        for (let k = 0; k < PER_ADDRESS; k++) {
            const socket = new from(`ws://127.0.0.1:${server.port}`);
            socket.onerror = () => undefined;
            flood.push(socket);
        }
    }
    await until(() => flood.filter(({readyState}) => readyState === WebSocket.OPEN).length >= FLOOD_OPEN, STEP_MS);
    const newcomer = await playerWith();
    expect(await until(() => isConnected(newcomer), STEP_MS), "a real newcomer joins through a flood of half-open connections from many made-up addresses");
    const returning = await playerWith({}, newcomer.browser);
    expect(await until(() => isConnected(returning) && newcomer.client.rejectReason === NetworkRejectReason.PlayingElsewhere, STEP_MS), "a returning player gets through the flood too");
    for (const socket of flood) socket.close();
    await leaveAll();
}

async function checkOneKeyTwice(): Promise<void> {
    const browser = new MemorySaveDataStore(), older = await playerWith({}, browser);
    await until(() => isConnected(older) && server.visitors.length === 1);
    const {playerId} = server.visitors[0];
    const newer = await playerWith({}, browser);
    await until(() => isConnected(newer) && server.visitors.length === 1);
    expect(server.visitors.length === 1 && server.visitors[0].playerId === playerId, `two joins with one key at once play one character, not two (${playerId} became ${JSON.stringify(server.visitors)})`);
    expect(older.client.rejectReason === NetworkRejectReason.PlayingElsewhere, "the older window is told it plays elsewhere");
    await leaveAll();
}

async function checkCodeTwice(): Promise<void> {
    const old = await playerWith();
    await until(() => isConnected(old) && server.visitors.length === 1);
    const {playerId} = server.visitors[0];
    askForMoveCode(old.world);
    await until(() => playerKeyringOf(old.world).moveCode !== undefined);
    const code = playerKeyringOf(old.world).moveCode!;
    const first = await playerWith(), second = await playerWith();
    moveCharacterHere(first.world, code);
    moveCharacterHere(second.world, code);
    await until(() => [first, second].every(mover => mover.client.rejectReason !== undefined || isConnected(mover)), STEP_MS);
    await until(() => server.visitors.some(({playerId: id}) => id === playerId));
    const holders = server.visitors.filter(({playerId: id}) => id === playerId).length;
    expect(holders === 1, `a code used twice at once moves the character once (${holders} hold it)`);
    await leaveAll();
}

async function checkStrangersNotKept(folder: string): Promise<void> {
    await server.kill();
    await server.start(0, {JSENGINE_SAVED_WORLD: folder});
    const strangers: Player[] = [];
    for (let i = 0; i < STRANGER_COUNT; i++) strangers.push(await playerWith());
    await until(() => server.visitors.length === STRANGER_COUNT);
    const strangerIds = server.visitors.map(({playerId}) => playerId);
    await until(() => false, SAVED_AFTER_MS);
    const files = readdirSync(folder).filter(name => name.startsWith("world.")).map(name => readFileSync(join(folder, name), "latin1")).join("");
    expect(strangerIds.length === STRANGER_COUNT && strangerIds.every(id => !files.includes(id)), `the ${STRANGER_COUNT} strangers who never moved leave no record in the saved world (checkSavedKeys shows a moved character is kept)`);
    await leaveAll();
    await server.kill();
}

async function checkCrashMidMove(folder: string): Promise<void> {
    await server.kill();
    await server.start(0, {JSENGINE_SAVED_WORLD: folder});
    const old = await playerWith();
    await until(() => isConnected(old) && server.visitors.length === 1);
    const movedId = server.visitors[0].playerId;
    askForMoveCode(old.world);
    await until(() => playerKeyringOf(old.world).moveCode !== undefined);
    const phone = await playerWith();
    moveCharacterHere(phone.world, playerKeyringOf(old.world).moveCode ?? "");
    await until(() => isConnected(phone) && old.client.rejectReason === NetworkRejectReason.PlayerMoved);
    const {port} = server;
    await server.kill();
    await server.start(port, {JSENGINE_SAVED_WORLD: folder});
    old.client.reconnect();
    await until(() => [old, phone].some(isConnected), START_MS);
    await until(() => false, SOON_MS);
    const holders = server.visitors.filter(({playerId}) => playerId === movedId).length;
    expect(holders <= 1, `a crash in the middle of a move never leaves the character in two places (${holders} hold it)`);
    await leaveAll();
    await server.kill();
}

async function main(): Promise<void> {
    checkFixture();
    await server.start(0);
    try {
        for (const check of [checkPlayer, checkMove, checkAddresses, checkHalfOpen, checkWaiting, checkOrigins, checkJoinFlood, checkOneKeyTwice, checkCodeTwice]) await check();
        await inTemporaryFolder(FOLDER_PREFIX, checkSavedKeys);
        await inTemporaryFolder(FOLDER_PREFIX, checkStrangersNotKept);
        await inTemporaryFolder(FOLDER_PREFIX, checkCrashMidMove);
    } finally {
        await server.kill();
    }
    finishTest("players");
}

void main();
