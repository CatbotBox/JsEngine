import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {cpSync, mkdirSync} from "fs";
import {createServer} from "net";
import type {AddressInfo} from "net";
import {join, resolve} from "path";
import {matchPlayPath} from "../../src/engine/coop";
import type {MatchSeat} from "../../src/engine/coop";
import {EntityQuery} from "../../src/engine/core";
import {leaderboardPath} from "../../src/engine/leaderboards";
import {GhostOwner, NetworkClientState, NetworkCloseReason} from "../../src/engine/network";
import type {WebSocketConstructor} from "../../src/engine/network";
import {clientFrame, rawClient, upgradeText} from "../../src/hosts/server/webSocketTestClient";
import type {RawClient} from "../../src/hosts/server/webSocketTestClient";
import {WebSocketOpcode} from "../../src/hosts/server/webSocketFrames";
import {buildGameServers} from "../../src/toolchain/build/gameServerBuild";
import {matchServersOf} from "../../src/toolchain/build/gameServerScripts";
import {writeBuiltGame} from "../../src/toolchain/testing/builtGame";
import {bunExecutable, isRunning, printedPort} from "../support/childServers";
import {TANKS_PROJECT} from "../support/demoProjects";
import {expect, finishTest, NETWORK_WARNINGS, recordConsole, skipPart} from "../support/integrationReport";
import {MatchVisitor} from "../support/matchVisitor";
import type {HeaderValues, MatchVisitorSocket} from "../support/matchVisitor";
import {BREAKING_TEXT, buildScriptedData, ScriptedBehaviour, ScriptedCommand, scriptedProcessesOf, writeScriptedGame} from "../support/scriptedMatchServer";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {forwardsNoAddress, startTunnelProxy} from "../support/tunnelProxy";
import type {ClientAddressOf, TunnelProxy} from "../support/tunnelProxy";
import {sleep, waitUntil} from "../support/waiting";
import {WebSocketPlayer} from "../support/webSocketPlayer";

const ROOT = resolve(__dirname, "..", "..");
const SITE_SERVER = join(ROOT, "tests", "support", "onlineSiteServer.ts");
const TANKS_FOLDER = join(ROOT, "demo", "tanks");
const TANKS = "tanks";
const FOLDER_PREFIX = "jsengine-online-matches-";
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const PUBLIC_HOST = "games.example.test";
const PUBLIC_ORIGIN = `https://${PUBLIC_HOST}`;
const FOREIGN_ORIGIN = "https://elsewhere.example.test";
const TEST_CLIENT_HEADER = "x-test-client";
const CLIENT = "203.0.113.5";
const OTHER_CLIENT = "203.0.113.6";
const SERVING_LINE = /^serving .* at http:\/\/localhost:(\d+)\//m;
const START_DEADLINE_MS = 30_000;
const WAIT_MS = 20_000;
const SOON_MS = 5_000;
const STEP_PAUSE_MS = 15;
const PLAYED_MS = 2_000;
const TEST_DEADLINE_MS = 240_000;
const EXPIRED_TEST_EXIT_CODE = 1;
const PLAYERS_PER_MATCH = 4;
const TWO_PLAYERS = 2;
const STARTS_PER_CLIENT = 4;
const LARGEST_MESSAGE_BYTES = 65_536;
const FAST_MESSAGES = 6;
const TINY_MESSAGES = 5_000;
const CLEAN_CLOSE_CODE = 1000;
const TEXT_CLOSE_CODE = 1003;
const MESSAGE_TOO_BIG_CODE = 1009;
const UNVISITED_MS = 15_000;
const EMPTY_MS = 60_000;
const SILENT_LINK_MS = 10_000;
const TIMER_SLACK_MS = 5_000;
const HAS_ORPHAN_KILLER = process.platform === "linux" || process.platform === "darwin";
const SIGN_OF_LIFE_LIMIT_MS = 12_000;
const USUAL_ANSWERS_MS = 2_000;
const USUAL_ANSWER_LIMIT_MS = 1_500;
const ASK_INTERVAL_MS = 100;
const SENT_TO_FROZEN_BYTES = 16_384;
const SCORED_GAME = "marble";
const SCORED_BOARD = {group: "levels", board: "level-1"};
const SCORED_GROUPS = [{id: SCORED_BOARD.group, best: "Lowest", min: 1, max: 600_000, details: [], boards: [SCORED_BOARD.board]}];
const CAN_FREEZE = process.platform !== "win32";
const {CountPlayers, Finish, BreakDown, Hang, Flood, FloodErrors, FloodSite, FillMemory} = ScriptedCommand;

recordConsole({forbiddenWarnings: NETWORK_WARNINGS});

const children = new Set<ChildProcess>();

function freePort(): Promise<number> {
    return new Promise((found, fail) => {
        const probe = createServer();
        probe.once("error", fail);
        probe.listen(ANY_FREE_PORT, LOOPBACK, () => {
            const {port} = probe.address() as AddressInfo;
            probe.close(() => found(port));
        });
    });
}

class ServedSite {
    public output = "";

    private constructor(public readonly folder: string, public readonly port: number, private readonly child: ChildProcess) {
        for (const stream of [child.stdout!, child.stderr!]) stream.on("data", (chunk: Buffer) => this.output += chunk.toString());
    }

    public static async start(folder: string): Promise<ServedSite> {
        const child = spawn(bunExecutable(), [SITE_SERVER, folder, `${folder}-data`], {cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: {...process.env, PORT: String(await freePort())}});
        children.add(child);
        const port = await printedPort(child, SERVING_LINE, START_DEADLINE_MS);
        if (port === undefined) throw new Error("the site server did not start");
        return new ServedSite(folder, port, child);
    }

    public static async ofScripted(folder: string, games: Readonly<Record<string, ScriptedBehaviour>>): Promise<ServedSite> {
        for (const [game, behaviour] of Object.entries(games)) writeScriptedGame(folder, game, behaviour);
        return await ServedSite.start(folder);
    }

    public visitor(origin?: string): MatchVisitor {
        return new MatchVisitor(this.port, origin);
    }

    public runningOf(game: string): readonly number[] {
        return scriptedProcessesOf(this.folder, game).filter(isRunning);
    }

    public endsAll(game: string, deadlineMs: number): Promise<boolean> {
        return waitUntil(() => this.runningOf(game).length === 0, deadlineMs);
    }

    public stop(signal: NodeJS.Signals): Promise<string | null> {
        return new Promise(done => {
            this.child.once("exit", (_, by) => done(by));
            this.child.kill(signal);
        });
    }
}

function closed(socket: MatchVisitorSocket, deadlineMs: number = SOON_MS): Promise<boolean> {
    return waitUntil(() => socket.closeCode !== undefined, deadlineMs);
}

function kill(processes: readonly number[]): void {
    for (const id of processes) process.kill(id, "SIGKILL");
}

function rawSocketText(game: string, {code, seat}: MatchSeat, port: number, headers: HeaderValues = {}): string {
    return upgradeText({Host: `${LOOPBACK}:${port}`, Origin: `http://${LOOPBACK}:${port}`, ...headers}, `/${matchPlayPath(game, code, seat)}`);
}

async function rawPlayer(game: string, seat: MatchSeat, port: number): Promise<RawClient> {
    const client = rawClient(port, rawSocketText(game, seat, port));
    if (!await waitUntil(() => client.text().includes(" 101 "), SOON_MS)) throw new Error(`the raw socket was refused: ${client.text()}`);
    return client;
}

async function useProxy(targetPort: number, publicHost: string, forwardedAddressOf: ClientAddressOf, use: (proxy: TunnelProxy) => Promise<void>): Promise<void> {
    const proxy = await startTunnelProxy({targetPort, publicHost, forwardedAddressOf});
    try {
        await use(proxy);
    } finally {
        await proxy.close();
    }
}

function visitorBehind(proxy: TunnelProxy, client: string): MatchVisitor {
    return new MatchVisitor(proxy.port, PUBLIC_ORIGIN, {[TEST_CLIENT_HEADER]: client});
}

async function checkMeeting(site: ServedSite): Promise<void> {
    const visitor = site.visitor(), [first, second] = await Promise.all([visitor.play("meeting", SOON_MS), visitor.play("meeting", SOON_MS)]);
    expect(first.seat.code === second.seat.code && site.runningOf("meeting").length === 1, "two players who ask at the same time land in one match");
    const count = await first.socket.answerTo(SOON_MS, CountPlayers);
    expect(count?.[1] === TWO_PLAYERS, `the match's process has both (${count?.[1]})`);
    const echoed = await second.socket.answerTo(SOON_MS, 1, 2, 3);
    expect(echoed?.join() === "1,2,3" && first.socket.messages.length === 1, "messages come back unchanged, to their own player only");
    const seats = [first.seat, second.seat];
    while (seats.length <= PLAYERS_PER_MATCH) seats.push((await visitor.quickPlay("meeting")).seatOrNone!);
    const [{code}] = seats, last = seats[PLAYERS_PER_MATCH].code;
    expect(seats.slice(0, PLAYERS_PER_MATCH).every(seat => seat.code === code) && last !== code, "a fifth player gets a new match");
    const full = await visitor.accept("meeting", code), invited = await visitor.accept("meeting", last.toLowerCase());
    expect(full.status === 409 && full.reason === "full", `an invite to a full match says so (${full.status} ${full.reason})`);
    expect(invited.seatOrNone?.code === last, "an invite to the other one gives a seat there");
    const used = visitor.connect("meeting", first.seat), guessed = visitor.connect("meeting", {...first.seat, seat: "0".repeat(32)}), elsewhere = visitor.connect("other", invited.seatOrNone!);
    expect(await closed(used) && await closed(guessed) && await closed(elsewhere) && !used.isOpen && !guessed.isOpen && !elsewhere.isOpen, "a used seat, a guessed one and one of another game open no socket");
    const answers = [await visitor.accept("meeting", "ZZZZZZ"), await visitor.accept("other", code), await visitor.quickPlay("meeting", {version: "0123456789abcdef"})];
    expect(answers.map(({status, reason}) => `${status} ${reason}`).join() === "404 ended,404 ended,409 outdated", `an unknown code, a code of another game and an old page are refused (${answers.map(({status, reason}) => `${status} ${reason}`).join()})`);
    first.socket.leave();
    second.socket.leave();
}

async function checkStrangers(site: ServedSite): Promise<void> {
    const visitor = site.visitor(), {seatOrNone: seat} = await visitor.quickPlay("strangers"), version = (await visitor.open("strangers"))!;
    const foreign = site.visitor(FOREIGN_ORIGIN), refusals = [await foreign.quickPlay("strangers", {version}), await foreign.accept("strangers", seat!.code, {version}), await site.visitor("null").quickPlay("strangers", {version})];
    expect(refusals.every(({status}) => status === 403), `a page of another site gets no match (${refusals.map(({status}) => status).join()})`);
    const statusLines: string[] = [], odd: readonly HeaderValues[] = [{Origin: FOREIGN_ORIGIN}, {Origin: ""}, {Host: "elsewhere.example.test"}, {Host: "elsewhere.example.test", "X-Forwarded-Host": "third.example.test"}];
    for (const headers of odd) {
        const client = rawClient(site.port, rawSocketText("strangers", seat!, site.port, headers));
        await waitUntil(client.ended, SOON_MS);
        statusLines.push(client.text().split("\r\n", 1)[0]);
    }
    expect(statusLines.every(line => line.startsWith("HTTP/1.1 403")), `nor a socket, whatever its Origin and Host say (${statusLines.join(", ")})`);
    const own = visitor.connect("strangers", seat!);
    expect(await waitUntil(() => own.isOpen, SOON_MS), "and the seat is still there for its own page");
    own.leave();
}

async function checkMessages(site: ServedSite): Promise<void> {
    const visitor = site.visitor(), player = async (mode: string): Promise<MatchVisitorSocket> => (await visitor.play("messages", SOON_MS, {mode})).socket;
    const large = await player("one"), fast = await player("one"), tiny = await player("one"), text = await player("one");
    large.sendAll(new Uint8Array(LARGEST_MESSAGE_BYTES));
    expect(await waitUntil(() => large.messages[0]?.length === LARGEST_MESSAGE_BYTES, SOON_MS), "a message of 64 KiB passes");
    large.sendAll(new Uint8Array(LARGEST_MESSAGE_BYTES + 1));
    expect(await closed(large) && large.closeCode === MESSAGE_TOO_BIG_CODE, `a larger one closes the socket (${large.closeCode})`);
    for (let count = 0; count < FAST_MESSAGES; count++) fast.sendAll(new Uint8Array(LARGEST_MESSAGE_BYTES));
    expect(await closed(fast), `more than 256 KiB a second closes it (${fast.closeCode})`);
    for (let count = 0; count < TINY_MESSAGES; count++) tiny.send(1);
    expect(await closed(tiny), `a flood of tiny messages closes it (${tiny.closeCode})`);
    text.sendAll("hello");
    expect(await closed(text) && text.closeCode === TEXT_CLOSE_CODE, `a text message closes it (${text.closeCode})`);
    const {seatOrNone: seat} = await visitor.quickPlay("messages", {mode: "one"}), deaf = await rawPlayer("messages", seat!, site.port), watcher = await player("one");
    deaf.socket.pause();
    deaf.socket.write(clientFrame(WebSocketOpcode.Binary, Uint8Array.of(Flood)));
    const counts: (number | undefined)[] = [], playersLeft = async (): Promise<number | undefined> => (await watcher.answerTo(SOON_MS, CountPlayers))?.[1];
    counts.push(await playersLeft());
    expect(await waitUntil(async () => await playersLeft() === 1, WAIT_MS), `a player who never reads is let go (${counts[0]} players before)`);
    deaf.socket.destroy();
    expect(site.runningOf("messages").length === 1, "the match itself goes on through all of this");
    watcher.leave();
}

async function checkTunnels(site: ServedSite): Promise<void> {
    await useProxy(site.port, PUBLIC_HOST, ({headers}) => headers[TEST_CLIENT_HEADER]?.toString(), async proxy => {
        const friend = visitorBehind(proxy, CLIENT), other = visitorBehind(proxy, OTHER_CLIENT), modes = Array.from({length: STARTS_PER_CLIENT + 1}, (_, index) => `mode-${index}`);
        const answers = [];
        for (const mode of modes) answers.push(await friend.quickPlay("tunnels", {mode}));
        const refused = answers[STARTS_PER_CLIENT];
        expect(answers.filter(({status}) => status === 200).length === STARTS_PER_CLIENT && refused.status === 429 && refused.reason === "tooSoon" && refused.retryAfterSeconds > 0, `a client behind the tunnel starts ${STARTS_PER_CLIENT} matches and no more (${answers.map(({status}) => status).join()}, retry after ${refused.retryAfterSeconds} s)`);
        const spoofing = new MatchVisitor(proxy.port, PUBLIC_ORIGIN, {[TEST_CLIENT_HEADER]: CLIENT, "x-forwarded-for": "198.51.100.77"});
        expect((await spoofing.quickPlay("tunnels", {mode: "another"})).status === 429, "an address it writes itself does not help");
        const joined = await other.play("tunnels", SOON_MS, {mode: modes[0]}), started = await other.quickPlay("tunnels", {mode: "another"});
        expect(joined.seat.code === answers[0].seatOrNone?.code && started.status === 200, "another client joins one of them through the tunnel and starts its own");
        expect((await joined.socket.answerTo(SOON_MS, 5))?.join() === "5", "and plays through it");
        joined.socket.leave();
    });
    await useProxy(site.port, PUBLIC_HOST, forwardsNoAddress, async proxy => {
        const friends = Array.from({length: PLAYERS_PER_MATCH}, () => visitorBehind(proxy, CLIENT)), answers = await Promise.all(friends.map(friend => friend.quickPlay("tunnels", {mode: "silent"})));
        expect(answers.every(({status}) => status === 200) && new Set(answers.map(({seatOrNone}) => seatOrNone?.code)).size === 1, `friends behind a tunnel that names nobody share a match (${answers.map(({status}) => status).join()})`);
    });
    await useProxy(site.port, `${LOOPBACK}:${site.port}`, forwardsNoAddress, async proxy => {
        const version = (await site.visitor().open("tunnels"))!, plain = await new MatchVisitor(proxy.port, PUBLIC_ORIGIN).quickPlay("tunnels", {mode: "silent", version});
        const named = await new MatchVisitor(proxy.port, PUBLIC_ORIGIN, {"X-Forwarded-Host": PUBLIC_HOST}).play("tunnels", SOON_MS, {mode: "rewritten", version});
        expect(plain.status === 403 && named.socket.isOpen, `a tunnel that rewrites the Host header has to send the public one along (${plain.status})`);
        named.socket.leave();
    });
}

async function checkRebuild(site: ServedSite): Promise<void> {
    const visitor = site.visitor(), {socket, seat} = await visitor.play("rebuilt", SOON_MS), old = (await visitor.open("rebuilt"))!;
    buildScriptedData(site.folder, "rebuilt", "the changed arena");
    const stale = await visitor.quickPlay("rebuilt", {version: old}), version = await visitor.open("rebuilt"), fresh = await visitor.quickPlay("rebuilt"), invited = await visitor.accept("rebuilt", seat.code);
    expect(stale.reason === "outdated" && version !== old && fresh.seatOrNone !== undefined && fresh.seatOrNone.code !== seat.code, `after a rebuild an old page has to reload, and a new one gets a new match (${stale.status} ${stale.reason})`);
    expect(invited.reason === "ended", `an invite to the old match has ended (${invited.reason})`);
    expect((await socket.answerTo(SOON_MS, 6))?.join() === "6", "players of the old match play on");
    socket.leave();
}

async function checkEmptyMatches(site: ServedSite): Promise<void> {
    const visitor = site.visitor(), startedMs = performance.now();
    const {socket} = await visitor.play("emptied", SOON_MS), stubborn = await visitor.quickPlay("stubborn");
    await visitor.quickPlay("unvisited");
    expect(stubborn.status === 200 && await site.endsAll("unvisited", UNVISITED_MS + TIMER_SLACK_MS) && performance.now() - startedMs >= UNVISITED_MS, `a match nobody comes to ends (after ${Math.round(performance.now() - startedMs)} ms)`);
    expect(await site.endsAll("stubborn", TIMER_SLACK_MS), "one that ignores its stop is killed");
    expect(site.runningOf("emptied").length === 1 && socket.closeCode === undefined, "one with a player goes on");
    socket.leave();
    const leftMs = performance.now();
    expect(await site.endsAll("emptied", EMPTY_MS + TIMER_SLACK_MS) && performance.now() - leftMs >= EMPTY_MS - TIMER_SLACK_MS, `and ends a minute after its last player left (after ${Math.round(performance.now() - leftMs)} ms)`);
}

async function checkBrokenMatches(site: ServedSite): Promise<void> {
    const visitor = site.visitor(), finished = await visitor.play("finished", SOON_MS);
    finished.socket.send(Finish);
    expect(await closed(finished.socket) && finished.socket.closeCode === CLEAN_CLOSE_CODE, `players of a match that finishes get a clean close (${finished.socket.closeCode})`);
    const ends = [];
    for (let crash = 0; crash < 3; crash++) {
        const {socket, seat} = await visitor.play("crashing", SOON_MS);
        if (crash === 0) kill(site.runningOf("crashing"));
        else socket.send(BreakDown);
        await closed(socket);
        ends.push(`${socket.closeCode} ${(await visitor.accept("crashing", seat.code)).reason}`);
    }
    expect(ends.every(end => end === `${CLEAN_CLOSE_CODE} ended`), `a killed or broken match is noticed at once (${ends.join(", ")})`);
    const paused = await visitor.quickPlay("crashing"), other = await visitor.play("finished", SOON_MS);
    expect(paused.status === 503 && paused.reason === "failed" && other.socket.isOpen, `after three crashes the game is paused, and others are not (${paused.status} ${paused.reason})`);
    other.socket.leave();
    const breaking = await visitor.quickPlay("breaking"), silentMs = performance.now(), silent = await Promise.all([visitor.quickPlay("silent"), visitor.quickPlay("silent")]);
    expect(breaking.reason === "failed", `a match that dies while it starts is refused (${breaking.status} ${breaking.reason})`);
    expect(silent.every(({reason}) => reason === "failed") && await site.endsAll("silent", SOON_MS), `one that never answers is given up after ${Math.round(performance.now() - silentMs)} ms, and killed`);
    const lines = site.output.split("\n");
    expect(lines.filter(line => line.startsWith("a match of crashing crashed: ")).length === 3 && lines.some(line => line === BREAKING_TEXT) && lines.some(line => line === "a match of finished started (1 running)"), "the log names the games, their crashes and their last errors");
    expect(!lines.some(line => line.includes(finished.seat.code) || line.includes(finished.seat.seat) || line.includes(`${LOOPBACK}:`)), "and no code, seat or address");
}

async function timed(times: number[], ask: () => Promise<boolean>): Promise<boolean> {
    const startMs = performance.now(), isAnswered = await ask();
    times.push(performance.now() - startMs);
    return isAnswered;
}

class Answers {
    public readonly times: Readonly<Record<"offer" | "scores" | "match", number[]>> = {offer: [], scores: [], match: []};
    public areAllGood = true;

    public constructor(private readonly site: ServedSite, private readonly healthy: MatchVisitorSocket) {
    }

    public get worstMs(): number {
        return Math.max(...Object.values(this.times).flat());
    }

    public get text(): string {
        return Object.entries(this.times).map(([name, times]) => `${name} ${Math.round(Math.max(...times))} ms`).join(", ");
    }

    public async askUntil(isDone: () => boolean, deadlineMs: number, step: () => void = () => undefined): Promise<void> {
        const {offer, scores, match} = this.times, address = `http://${LOOPBACK}:${this.site.port}`, endMs = performance.now() + deadlineMs;
        while (!isDone() && performance.now() < endMs) {
            step();
            const answered = await Promise.all([
                timed(offer, async () => await this.site.visitor().open("healthy") !== undefined),
                timed(scores, async () => (await fetch(`${address}/${leaderboardPath(SCORED_GAME, SCORED_BOARD)}`)).ok),
                timed(match, async () => (await this.healthy.answerTo(SOON_MS, 9))?.join() === "9"),
            ]);
            this.areAllGood &&= answered.every(isGood => isGood);
            await sleep(ASK_INTERVAL_MS);
        }
    }
}

async function checkHoldUps(site: ServedSite): Promise<void> {
    const visitor = site.visitor(), bad = ["frozen", "looping", "errors", "reports", "hungry"] as const, {socket: healthy} = await visitor.play("healthy", SOON_MS);
    const sockets = new Map<string, MatchVisitorSocket>(), goneAfterMs = new Map<string, number>();
    for (const game of bad) sockets.set(game, (await visitor.play(game, SOON_MS)).socket);
    const usual = new Answers(site, healthy), meanwhile = new Answers(site, healthy);
    let startMs = performance.now();
    await usual.askUntil(() => performance.now() - startMs > USUAL_ANSWERS_MS, SOON_MS);
    const frozen = sockets.get("frozen")!, commands = {looping: Hang, errors: FloodErrors, reports: FloodSite, hungry: FillMemory};
    startMs = performance.now();
    if (CAN_FREEZE) site.runningOf("frozen").forEach(id => process.kill(id, "SIGSTOP"));
    else frozen.send(Hang);
    for (const [game, command] of Object.entries(commands)) sockets.get(game)!.send(command);
    const late = visitor.connect("frozen", (await visitor.quickPlay("frozen")).seatOrNone!);
    await meanwhile.askUntil(() => goneAfterMs.size === bad.length, SIGN_OF_LIFE_LIMIT_MS + TIMER_SLACK_MS, () => {
        if (frozen.closeCode === undefined) frozen.sendAll(new Uint8Array(SENT_TO_FROZEN_BYTES));
        for (const game of bad) if (!goneAfterMs.has(game) && site.runningOf(game).length === 0) goneAfterMs.set(game, performance.now() - startMs);
    });
    expect(meanwhile.areAllGood && meanwhile.worstMs < USUAL_ANSWER_LIMIT_MS, `while matches freeze, loop, flood and hoard, everything else answers within ${USUAL_ANSWER_LIMIT_MS} ms (at worst ${meanwhile.text}; before that ${usual.text})`);
    const isGoneWithin = (limitMs: number, ...games: readonly string[]): boolean => games.every(game => (goneAfterMs.get(game) ?? Infinity) < limitMs);
    const goneText = [...goneAfterMs].map(([game, ms]) => `${game} ${Math.round(ms)} ms`).join(", ");
    expect(isGoneWithin(SOON_MS, "errors", "reports", "hungry") && isGoneWithin(SIGN_OF_LIFE_LIMIT_MS + TIMER_SLACK_MS, "frozen", "looping"), `the bad matches are gone within their limits (${goneText})`);
    const told = [...sockets.values(), late];
    expect(await waitUntil(() => told.every(({closeCode}) => closeCode === CLEAN_CLOSE_CODE), SOON_MS), `and their players are told (${told.map(({closeCode}) => closeCode).join()})`);
    expect(healthy.closeCode === undefined && site.runningOf("healthy").length === 1, "the good match plays on");
    const problems = {frozen: "gave no sign of life", looping: "gave no sign of life", errors: "printed too many errors", reports: "sent the site too many messages", hungry: "of memory"};
    expect(Object.entries(problems).every(([game, problem]) => site.output.split("\n").some(line => line.startsWith(`a match of ${game} crashed: `) && line.includes(problem))), "the log says what was wrong with each");
    healthy.leave();
}

async function checkSiteEnd(folder: string, signal: NodeJS.Signals): Promise<void> {
    const site = await ServedSite.ofScripted(join(folder, signal.toLowerCase()), {playing: ScriptedBehaviour.Playing, stubborn: ScriptedBehaviour.Stubborn, hanging: ScriptedBehaviour.Playing, silent: ScriptedBehaviour.Silent});
    const visitor = site.visitor(), {socket} = await visitor.play("playing", SOON_MS), games = ["playing", "stubborn", "hanging", "silent"];
    await visitor.play("stubborn", SOON_MS);
    if (HAS_ORPHAN_KILLER) (await visitor.play("hanging", SOON_MS)).socket.send(Hang);
    void visitor.quickPlay("silent").catch(() => undefined);
    await waitUntil(() => site.runningOf("silent").length === 1, SOON_MS);
    const processes = games.flatMap(game => site.runningOf(game)), endedBy = await site.stop(signal);
    const isAllGone = await waitUntil(() => !processes.some(isRunning), SOON_MS);
    expect(processes.length === (HAS_ORPHAN_KILLER ? 4 : 3) && isAllGone && endedBy === signal, `${signal} of the site leaves none of its ${processes.length} matches, not even hanging ones`);
    kill(processes.filter(isRunning));
    await closed(socket);
    if (signal !== "SIGKILL") expect(socket.closeCode === CLEAN_CLOSE_CODE, `and says goodbye to the players (${socket.closeCode})`);
}

function pageSockets(origin: string): WebSocketConstructor {
    return class extends WebSocket {
        public constructor(url: string) {
            super(url, {headers: {Origin: origin}} as unknown as string[]);
        }
    } as unknown as WebSocketConstructor;
}

function ownersSeenBy({world}: WebSocketPlayer): number {
    const owners = new Set<number>(), query = new EntityQuery(world, [GhostOwner]);
    query.stream({read: {owner: GhostOwner}}).forEach(({owner}) => owners.add(owner.connectionId));
    query.dispose();
    return owners.size;
}

async function checkRealGame(folder: string): Promise<void> {
    if (process.versions.bun === undefined) {
        skipPart("a real game", "building projects needs bun");
        return;
    }
    const siteFolder = join(folder, "real");
    mkdirSync(siteFolder);
    cpSync(TANKS_FOLDER, join(siteFolder, TANKS), {recursive: true});
    await buildGameServers(TANKS_FOLDER, matchServersOf(siteFolder));
    const site = await ServedSite.start(siteFolder), players: WebSocketPlayer[] = [];
    await useProxy(site.port, PUBLIC_HOST, () => CLIENT, async proxy => {
        const visitor = visitorBehind(proxy, CLIENT), seats = [];
        for (let count = 0; count < TWO_PLAYERS; count++) players.push(await WebSocketPlayer.start(TANKS_PROJECT, pageSockets(PUBLIC_ORIGIN)));
        for (const player of players) {
            const {seatOrNone: seat} = await visitor.quickPlay(TANKS);
            seats.push(seat!);
            player.join(`ws://${LOOPBACK}:${proxy.port}/${matchPlayPath(TANKS, seat!.code, seat!.seat)}`);
        }
        const step = (): void => players.forEach(player => player.step()), waiting = {step, pollIntervalMs: STEP_PAUSE_MS};
        const met = await waitUntil(() => players.every(player => ownersSeenBy(player) === TWO_PLAYERS), WAIT_MS, waiting);
        expect(met && seats[0].code === seats[1].code, `two real players meet in one match through the tunnel (${players.map(({client}) => client.state + (client.closeDetail ?? "")).join()})`);
        const endMs = performance.now() + PLAYED_MS;
        await waitUntil(() => performance.now() > endMs, WAIT_MS, waiting);
        expect(players.every(({client}) => client.state === NetworkClientState.Connected), "and play on");
        const {seatOrNone: seat} = await site.visitor().quickPlay(TANKS), silentMs = performance.now(), silent = await rawPlayer(TANKS, seat!, site.port);
        const letGo = await waitUntil(silent.ended, SILENT_LINK_MS + TIMER_SLACK_MS, waiting);
        expect(letGo && players.every(({client}) => client.state === NetworkClientState.Connected), `somebody who connects and says nothing is let go (after ${Math.round(performance.now() - silentMs)} ms)`);
        silent.socket.destroy();
        await site.stop("SIGTERM");
        const told = await waitUntil(() => players.every(({client}) => client.state === NetworkClientState.Disconnected), WAIT_MS, waiting);
        expect(told && players.every(({client}) => client.closeReason === NetworkCloseReason.ClosedByPeer), `when the site stops, their games learn that the match ended (${players.map(({client}) => client.closeReason).join()})`);
        for (const player of players) player.leave();
    });
}

async function checkScriptedMatches(folder: string): Promise<void> {
    const {Playing, Silent, Breaking, Stubborn} = ScriptedBehaviour;
    const meeting = await ServedSite.ofScripted(join(folder, "meeting"), {meeting: Playing, other: Playing, strangers: Playing, messages: Playing, rebuilt: Playing});
    const tunnels = await ServedSite.ofScripted(join(folder, "tunnels"), {tunnels: Playing});
    const ending = await ServedSite.ofScripted(join(folder, "ending"), {emptied: Playing, unvisited: Playing, stubborn: Stubborn});
    const broken = await ServedSite.ofScripted(join(folder, "broken"), {finished: Playing, crashing: Playing, breaking: Breaking, silent: Silent});
    await Promise.all([
        checkMeeting(meeting).then(() => checkStrangers(meeting)).then(() => checkMessages(meeting)).then(() => checkRebuild(meeting)),
        checkTunnels(tunnels),
        checkEmptyMatches(ending),
        checkBrokenMatches(broken),
    ]);
}

async function checkHeldUpSite(folder: string): Promise<void> {
    const {Playing} = ScriptedBehaviour, siteFolder = join(folder, "held-up");
    writeBuiltGame(siteFolder, SCORED_GAME, SCORED_GROUPS);
    await checkHoldUps(await ServedSite.ofScripted(siteFolder, {healthy: Playing, frozen: Playing, looping: Playing, errors: Playing, reports: Playing, hungry: Playing}));
}

async function main(folder: string): Promise<void> {
    await Promise.all([checkScriptedMatches(folder), checkRealGame(folder), ...(["SIGTERM", "SIGINT", "SIGKILL"] as const).map(signal => checkSiteEnd(folder, signal))]);
    await checkHeldUpSite(folder);
    finishTest("online matches");
}

process.on("exit", () => children.forEach(child => child.kill("SIGKILL")));
setTimeout(() => {
    console.error("FAIL the online matches test ran out of time");
    process.exit(EXPIRED_TEST_EXIT_CODE);
}, TEST_DEADLINE_MS).unref();
void inTemporaryFolder(FOLDER_PREFIX, main);
