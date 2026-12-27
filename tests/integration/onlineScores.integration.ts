import {spawn, spawnSync} from "child_process";
import type {ChildProcess} from "child_process";
import {existsSync} from "fs";
import {createServer} from "http";
import type {IncomingMessage} from "http";
import {connect, createServer as createTcpServer} from "net";
import type {AddressInfo} from "net";
import {join, resolve} from "path";
import {leaderboardPath, onlineOfferPath} from "../../src/engine/leaderboards";
import type {LeaderboardPage} from "../../src/engine/leaderboards";
import {NodeWebSocketUpgrades} from "../../src/hosts/server";
import {writeBuiltGame, writeBuiltGameWithoutBoards} from "../../src/toolchain/testing/builtGame";
import {bunExecutable, printedPort} from "../support/childServers";
import {expect, finishTest} from "../support/integrationReport";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {forwardsNoAddress, startTunnelProxy} from "../support/tunnelProxy";
import type {ClientAddressOf, TunnelProxy} from "../support/tunnelProxy";
import {waitUntil} from "../support/waiting";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const SITE_SERVER = join(ROOT, "tests", "support", "onlineSiteServer.ts");
const FOLDER_PREFIX = "jsengine-online-scores-";
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const PUBLIC_HOST = "games.example.test";
const TEST_CLIENT_HEADER = "x-test-client";
const FORWARDED_FOR_HEADER = "x-forwarded-for";
const SERVING_LINE = /^serving .* at http:\/\/localhost:(\d+)\//m;
const SCORES_FILE = "scores.sqlite";
const START_DEADLINE_MS = 30000;
const STEP_DEADLINE_MS = 10000;
const TEST_DEADLINE_MS = 120000;
const EXPIRED_TEST_EXIT_CODE = 1;
const GAME = "marble";
const PLAIN_GAME = "swarm";
const GROUP = "levels";
const BOARDS: readonly string[] = Array.from({length: 40}, (_, index) => `level-${index + 1}`);
const [FIRST_BOARD, SECOND_BOARD, THIRD_BOARD, FOURTH_BOARD] = BOARDS;
const GROUPS = [{id: GROUP, best: "Lowest", min: 1, max: 600000, details: [{id: "falls", max: 99}], boards: [...BOARDS]}];
const JSON_TYPE = "application/json";
const OVERSIZED_BODY_CHARACTERS = 5000;
const POSTS_PER_CLIENT = 60;
const FRIENDS: readonly string[] = ["Ann", "Ben", "Cem", "Dea", "Eli"];
const POSTS_PER_FRIEND = 20;
const STREAMING_PLAYERS: readonly string[] = ["Run1", "Run2", "Run3", "Run4", "Run5", "Run6", "Run7", "Run8"];
const ACKNOWLEDGED_BEFORE_KILL = 60;
const LARGE_MESSAGE_BYTES = 200_000;
const INTEGRITY_SCRIPT = `const {Database} = require("bun:sqlite"); console.log(new Database(process.argv.at(-1)).query("pragma integrity_check").get().integrity_check);`;

interface SiteFolders {
    readonly site: string;
    readonly data: string;
}

interface RunningSite {
    readonly port: number;
    readonly child: ChildProcess;
}

interface Score {
    readonly name: string;
    readonly score: number;
    readonly board: string;
}

interface Answer {
    readonly status: number;
    readonly page: LeaderboardPage;
}

const children = new Set<ChildProcess>();

function killChildren(): void {
    for (const child of children) child.kill("SIGKILL");
}

function freePort(): Promise<number> {
    return new Promise((found, fail) => {
        const probe = createTcpServer();
        probe.once("error", fail);
        probe.listen(ANY_FREE_PORT, LOOPBACK, () => {
            const {port} = probe.address() as AddressInfo;
            probe.close(() => found(port));
        });
    });
}

async function startSite(folders: readonly string[]): Promise<RunningSite> {
    const child = spawn(bunExecutable(), [SITE_SERVER, ...folders], {cwd: ROOT, stdio: ["ignore", "pipe", "inherit"], env: {...process.env, PORT: String(await freePort())}});
    children.add(child);
    child.once("exit", () => children.delete(child));
    const port = await printedPort(child, SERVING_LINE, START_DEADLINE_MS);
    if (port === undefined) throw new Error("the site server did not start");
    return {port, child};
}

function stopped({child}: RunningSite, signal: NodeJS.Signals): Promise<void> {
    return new Promise(done => {
        child.once("exit", () => done());
        child.kill(signal);
    });
}

function addressOf(port: number, path: string): string {
    return `http://${LOOPBACK}:${port}/${path}`;
}

function boardAddress(port: number, board: string): string {
    return addressOf(port, leaderboardPath(GAME, {group: GROUP, board}));
}

function clientHeaders(clientOrNone: string | undefined): Record<string, string> {
    return clientOrNone === undefined ? {} : {[TEST_CLIENT_HEADER]: clientOrNone};
}

async function post(port: number, {name, score, board}: Score, client?: string): Promise<Answer> {
    const response = await fetch(boardAddress(port, board), {method: "POST", headers: {"Content-Type": JSON_TYPE, ...clientHeaders(client)}, body: JSON.stringify({name, score, details: {falls: 0}})});
    return {status: response.status, page: await response.json() as LeaderboardPage};
}

async function pageOf(port: number, board: string, name: string): Promise<LeaderboardPage> {
    return await (await fetch(`${boardAddress(port, board)}?name=${encodeURIComponent(name)}`)).json() as LeaderboardPage;
}

function rowsOf(page: LeaderboardPage): string {
    return page.rows.map(({place, name, score}) => `${place} ${name} ${score}`).join(", ");
}

function answerToRaw(port: number, text: string): Promise<string> {
    return new Promise(done => {
        let answer = "";
        const socket = connect(port, LOOPBACK, () => socket.write(text));
        socket.on("data", (bytes: Buffer) => answer += bytes.toString());
        socket.on("error", () => undefined);
        socket.on("close", () => done(answer));
    });
}

async function checkSharedScores({port}: RunningSite): Promise<void> {
    const offer = await (await fetch(addressOf(port, onlineOfferPath(GAME)))).json() as {readonly leaderboards: boolean};
    expect(offer.leaderboards, "the game with declared boards offers online leaderboards");
    const mia = await post(port, {name: "Mia", score: 4200, board: FIRST_BOARD});
    const tom = await post(port, {name: "Tom", score: 3100, board: FIRST_BOARD});
    expect(mia.status === 200 && rowsOf(mia.page) === "1 Mia 4200", `the first player sees the own score (${rowsOf(mia.page)})`);
    expect(tom.status === 200 && rowsOf(tom.page) === "1 Tom 3100, 2 Mia 4200", `the second player sees both scores (${rowsOf(tom.page)})`);
    const seen = await pageOf(port, FIRST_BOARD, "mia");
    expect(seen.count === 2 && seen.own?.place === 2, `the first player sees the second one's better score and the own place (${rowsOf(seen)}, own place ${seen.own?.place})`);
}

async function checkRefusals({port}: RunningSite): Promise<void> {
    const address = boardAddress(port, FIRST_BOARD), headers = {"Content-Type": JSON_TYPE};
    const statusOf = async (path: string, init: RequestInit = {}): Promise<number> => (await fetch(path, init)).status;
    const statuses = await Promise.all([
        statusOf(address, {method: "POST", headers, body: "{"}),
        statusOf(address, {method: "POST", headers, body: JSON.stringify({name: "Eve", score: 0, details: {falls: 0}})}),
        statusOf(address, {method: "POST", headers, body: "x".repeat(OVERSIZED_BODY_CHARACTERS)}),
        statusOf(address, {method: "POST", headers: {"Content-Type": "text/plain"}, body: "{}"}),
        statusOf(address, {method: "DELETE"}),
        statusOf(addressOf(port, onlineOfferPath("tetris"))),
        statusOf(`${address}%2F..%2F..`),
    ]);
    expect(statuses.join() === "400,400,413,415,405,404,404", `bad, unfitting, oversized, untyped and misplaced requests are refused (${statuses.join()})`);
    const head = `POST /${leaderboardPath(GAME, {group: GROUP, board: FIRST_BOARD})} HTTP/1.1\r\nHost: ${PUBLIC_HOST}\r\nContent-Type: ${JSON_TYPE}\r\n`;
    const chunk = "x".repeat(4096), unannounced = await answerToRaw(port, `${head}Transfer-Encoding: chunked\r\n\r\n${chunk.length.toString(16)}\r\n${chunk}\r\n`);
    expect(unannounced.startsWith("HTTP/1.1 413 "), `an oversized body of unannounced length is refused before it ends, and the connection closes (${unannounced.split("\r\n", 1)[0]})`);
    const slow = await answerToRaw(port, `${head}Content-Length: 60\r\n\r\n{"name":`);
    expect(slow.startsWith("HTTP/1.1 408 "), `a body that never arrives is given up, and the connection closes (${slow.split("\r\n", 1)[0]})`);
    const page = await pageOf(port, FIRST_BOARD, "Eve");
    expect(page.count === 2 && page.own === undefined, "none of the refused scores is on the board");
}

async function checkPages({port}: RunningSite, momentSuffix: string): Promise<void> {
    const page = await fetch(addressOf(port, `${GAME}/`)), folder = await fetch(addressOf(port, GAME), {redirect: "manual"}), missing = await fetch(addressOf(port, "missing"));
    const text = await page.text();
    expect(text === `the page of ${GAME}` && folder.status === 302 && missing.status === 404, `the site's own pages answer ${momentSuffix} (${page.status}, ${folder.status}, ${missing.status})`);
}

async function useProxy(targetPort: number, forwardedAddressOf: ClientAddressOf, use: (proxy: TunnelProxy) => Promise<void>): Promise<void> {
    const proxy = await startTunnelProxy({targetPort, publicHost: PUBLIC_HOST, forwardedAddressOf});
    try {
        await use(proxy);
    } finally {
        await proxy.close();
    }
}

function testClientOf(request: IncomingMessage): string | undefined {
    return request.headers[TEST_CLIENT_HEADER]?.toString();
}

async function checkClientsBehindTunnel({port}: RunningSite): Promise<void> {
    await useProxy(port, testClientOf, async proxy => {
        const eager = "203.0.113.5", other = "203.0.113.6", statuses: number[] = [];
        for (let index = 0; index <= POSTS_PER_CLIENT; index++) statuses.push((await post(proxy.port, {name: "Eager", score: 5000 - index, board: SECOND_BOARD}, eager)).status);
        expect(statuses.every((status, index) => status === (index < POSTS_PER_CLIENT ? 200 : 429)), `a client behind the tunnel posts ${POSTS_PER_CLIENT} scores a minute and no more (${statuses.filter(status => status === 200).length} kept)`);
        const spoofed = await fetch(boardAddress(proxy.port, SECOND_BOARD), {method: "POST", headers: {"Content-Type": JSON_TYPE, [TEST_CLIENT_HEADER]: eager, [FORWARDED_FOR_HEADER]: "198.51.100.77"}, body: "{}"});
        expect(spoofed.status === 429 && Number(spoofed.headers.get("retry-after")) > 0, `an address it writes itself does not help (${spoofed.status}, retry after ${spoofed.headers.get("retry-after")} s)`);
        const answer = await post(proxy.port, {name: "Other", score: 1000, board: SECOND_BOARD}, other);
        expect(answer.status === 200 && answer.page.rows[0].name === "Other", `another client behind the same tunnel is still served (${answer.status})`);
        const page = await fetch(addressOf(proxy.port, `${GAME}/`));
        expect(await page.text() === `the page of ${GAME}`, "the game's page answers through the tunnel");
    });
}

async function checkFriendsBehindSilentTunnel({port}: RunningSite): Promise<void> {
    await useProxy(port, forwardsNoAddress, async proxy => {
        const statuses = await Promise.all(FRIENDS.map(async (name, friend) => {
            const own: number[] = [];
            for (let index = 0; index < POSTS_PER_FRIEND; index++) own.push((await post(proxy.port, {name, score: 9000 - index * 10 + friend, board: THIRD_BOARD})).status);
            return own;
        }));
        const kept = statuses.flat().filter(status => status === 200).length, page = await pageOf(proxy.port, THIRD_BOARD, FRIENDS[0]);
        expect(kept === FRIENDS.length * POSTS_PER_FRIEND && page.count === FRIENDS.length, `friends behind a tunnel that names no client are all served (${kept} scores, ${page.count} players)`);
    });
}

function opened(socket: WebSocket): Promise<boolean> {
    return new Promise(done => {
        socket.onopen = () => done(true);
        socket.onerror = () => done(false);
    });
}

async function checkWebSocketsThroughTunnel(): Promise<void> {
    const upgrades = new NodeWebSocketUpgrades(), upgradeHosts: string[] = [];
    let closedConnections = 0;
    const describe = ({headers}: IncomingMessage): string => `${headers.host} for ${headers[FORWARDED_FOR_HEADER]}`;
    const echo = createServer((request, response) => response.end(describe(request)));
    echo.on("upgrade", (request, socket, head) => {
        upgradeHosts.push(`${request.url} ${describe(request)}`);
        upgrades.accept(request, socket, head, connection => ({opened: () => undefined, received: message => connection.send(message), closed: () => closedConnections++}));
    });
    await new Promise<void>(done => echo.listen(ANY_FREE_PORT, LOOPBACK, done));
    await useProxy((echo.address() as AddressInfo).port, () => "203.0.113.5", async proxy => {
        const http = await (await fetch(addressOf(proxy.port, "match"))).text();
        expect(http === `${PUBLIC_HOST} for 203.0.113.5`, `the tunnel passes requests on under its public name with the client's address (${http})`);
        const received: Uint8Array[] = [], socket = new WebSocket(`ws://${LOOPBACK}:${proxy.port}/match?room=1`);
        socket.binaryType = "arraybuffer";
        socket.onmessage = ({data}) => received.push(new Uint8Array(data as ArrayBuffer));
        const isOpen = await opened(socket), sent = [Uint8Array.of(1, 2, 3), new Uint8Array(LARGE_MESSAGE_BYTES).fill(7)];
        for (const message of sent) socket.send(message);
        const echoed = isOpen && await waitUntil(() => received.length === sent.length, STEP_DEADLINE_MS);
        expect(echoed && sent.every((message, index) => Buffer.compare(message, received[index]) === 0), `small and large WebSocket messages come back through the tunnel (${received.map(({length}) => length).join(", ")} bytes)`);
        expect(upgradeHosts.join() === `/match?room=1 ${PUBLIC_HOST} for 203.0.113.5`, `the WebSocket asks under the public name too (${upgradeHosts.join()})`);
        socket.close();
        expect(await waitUntil(() => closedConnections === 1, STEP_DEADLINE_MS), "closing the page's WebSocket closes the server's side");
    });
    upgrades.close();
    await new Promise(done => echo.close(done));
}

function scoresCommand(folders: SiteFolders, ...args: readonly string[]): string {
    const {stdout, stderr} = spawnSync(bunExecutable(), [CLI, "scores", ...args, "--online-data", folders.data], {cwd: ROOT, encoding: "utf8"});
    return (stdout + stderr).trim();
}

async function checkCommandWhileServing(folders: SiteFolders, {port}: RunningSite): Promise<void> {
    await post(port, {name: "Rude", score: 1, board: FOURTH_BOARD});
    await post(port, {name: "Rude", score: 1, board: FIRST_BOARD});
    const listed = scoresCommand(folders, "list", GAME);
    expect(listed.includes(`${GAME}/${GROUP}/${FIRST_BOARD}: 3 scores\n  1.  Rude  1     falls=0`), "jsengine scores list prints the boards while the server runs");
    const removed = scoresCommand(folders, "remove", "rude");
    expect(removed === "removed 2 scores of rude", `jsengine scores remove deletes a player while the server runs (${removed})`);
    const page = await pageOf(port, FIRST_BOARD, "Rude");
    expect(rowsOf(page) === "1 Tom 3100, 2 Mia 4200" && page.own === undefined, `the server shows the board without that player at once (${rowsOf(page)})`);
    expect((await post(port, {name: "Mia", score: 3000, board: FIRST_BOARD})).page.own?.place === 1, "and keeps new scores after it");
}

async function checkRestart(folders: SiteFolders, site: RunningSite): Promise<RunningSite> {
    await stopped(site, "SIGTERM");
    const again = await startSite([folders.site, folders.data]), page = await pageOf(again.port, FIRST_BOARD, "Mia");
    expect(rowsOf(page) === "1 Mia 3000, 2 Tom 3100", `a server that was stopped and started again has the same scores (${rowsOf(page)})`);
    return again;
}

async function checkKilledServer(folders: SiteFolders, site: RunningSite): Promise<void> {
    const acknowledged: Score[] = [];
    let isKilled = false;
    const streams = STREAMING_PLAYERS.map(async (name, player) => {
        for (const [index, board] of BOARDS.entries()) {
            const score = {name, board, score: 1000 + index * STREAMING_PLAYERS.length + player};
            const answer = await post(site.port, score).catch(() => undefined);
            if (answer?.status !== 200) return isKilled;
            acknowledged.push(score);
        }
        return false;
    });
    await waitUntil(() => acknowledged.length >= ACKNOWLEDGED_BEFORE_KILL, STEP_DEADLINE_MS, {pollIntervalMs: 1});
    isKilled = true;
    await stopped(site, "SIGKILL");
    const wereCut = await Promise.all(streams);
    expect(wereCut.some(wasCut => wasCut), `the server was killed while scores arrived (${acknowledged.length} acknowledged)`);
    const again = await startSite([folders.site, folders.data]);
    const lost: string[] = [];
    for (const {name, score, board} of acknowledged) if ((await pageOf(again.port, board, name)).own?.score !== score) lost.push(`${name} on ${board}`);
    expect(lost.length === 0, `every acknowledged score is still there after the kill${lost.length === 0 ? "" : `, except ${lost.join(", ")}`}`);
    expect((await post(again.port, {name: "Mia", score: 2000, board: FIRST_BOARD})).status === 200, "the restarted server keeps new scores");
    await stopped(again, "SIGTERM");
    const integrity = spawnSync(bunExecutable(), ["-e", INTEGRITY_SCRIPT, join(folders.data, SCORES_FILE)], {encoding: "utf8"}).stdout.trim();
    expect(integrity === "ok", `the file is sound (${integrity})`);
}

async function checkWithoutOnline({site, data}: SiteFolders): Promise<void> {
    const plain = await startSite([site]), answer = await fetch(addressOf(plain.port, onlineOfferPath(GAME))), text = await answer.text();
    expect(answer.status === 404 && text === "Not found", `without online scores the same path is the site's plain 404 (${answer.status} ${text})`);
    await checkPages(plain, "without online scores");
    expect(!existsSync(data), "and no data folder is made");
    await stopped(plain, "SIGTERM");
}

async function main(): Promise<void> {
    process.on("exit", killChildren);
    setTimeout(() => {
        console.error("FAIL the online scores test ran out of time");
        process.exit(EXPIRED_TEST_EXIT_CODE);
    }, TEST_DEADLINE_MS).unref();
    await inTemporaryFolder(FOLDER_PREFIX, async folder => {
        const folders = {site: join(folder, "site"), data: join(folder, "data")};
        writeBuiltGame(folders.site, GAME, GROUPS);
        writeBuiltGameWithoutBoards(folders.site, PLAIN_GAME);
        await checkWithoutOnline(folders);
        const site = await startSite([folders.site, folders.data]);
        await checkSharedScores(site);
        await checkRefusals(site);
        await checkPages(site, "next to online scores");
        await checkClientsBehindTunnel(site);
        await checkFriendsBehindSilentTunnel(site);
        await checkWebSocketsThroughTunnel();
        await checkCommandWhileServing(folders, site);
        await checkKilledServer(folders, await checkRestart(folders, site));
    });
    finishTest("online scores integration test");
}

void main();
