import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {matchesPath, matchPath, matchPlayPath} from "../../../engine/coop";
import type {MatchSeat} from "../../../engine/coop";
import type {NetworkTransportHandlers} from "../../../engine/network";
import type {TeamScoreReport} from "../../../engine/platform";
import {capturedConsole} from "../../../engine/testing/consoleCapture";
import type {CapturedConsole} from "../../../engine/testing/consoleCapture";
import {afterEach, beforeEach, describe, expect, test} from "../../../engine/testing/harness";
import {nextTask} from "../../../engine/testing/promises";
import {ISOLATION_HEADERS} from "../../../hosts/desktop";
import {gameServerScriptIn, matchServersOf} from "../../build/gameServerScripts";
import {writeBuiltFile, writeBuiltGameWithoutBoards} from "../../testing/builtGame";
import {EMPTY_MATCH_MS, SEAT_HOLD_MS, UNVISITED_MATCH_MS} from "./matchDirectory";
import {CRASH_PAUSE_MS, LOOKUP_ALLOWANCE, MAX_MATCH_PLAYERS, MAX_MATCHES, MAX_PLACES_PER_CLIENT, START_ALLOWANCE} from "./matchLimits";
import {MATCH_ANSWER_TIMEOUT_MS} from "./matchPlayers";
import {MATCH_START_TIMEOUT_MS, MATCH_STOP_GRACE_MS, TEAM_SCORE_INTERVAL_MS} from "./matchProcess";
import {MATCH_SILENCE_MS, SIGN_OF_LIFE_INTERVAL_MS} from "./matchWatch";
import {SITE_END_LIMIT_MS} from "./siteMatches";
import {MatchSite} from "./matchSite";
import {BROKE_DOWN, EXITED, FakeBrowser, FakeChildren, FakeMatchSocket, KILLED, ManualClock} from "./matchTestRig";

const HOST = "games.example";
const SITE = `https://${HOST}`;
const PROXY = "127.0.0.1";
const TANKS = "tanks";
const SWARM = "swarm";
const COOP = "coop";
const DATA_FILE = "scenes/arena.scene.json";
const JSON_TYPE = "application/json";
const BODY_DEADLINE_MS = 40;
const FIRST_PORT = 50_000;
const SECOND_MS = 1000;
const TEAM_SCORE = {kind: "teamScore", group: "coop", board: "hard", score: 700, details: {wave: 3}};
const STOP = {kind: "stop"} as const;
const WRONG_SEAT = "0123456789abcdef0123456789abcdef";
const CLIENT = "203.0.113.7";
const OTHER_CLIENT = "203.0.113.8";

type Refusal = readonly [status: number, reason: string | undefined];

interface AskSettings {
    readonly client?: string;
    readonly mode?: string;
    readonly version?: string;
    readonly name?: unknown;
    readonly headers?: Readonly<Record<string, string | undefined>>;
}

interface PlayingBrowser {
    readonly browser: FakeBrowser;
    readonly handlers: NetworkTransportHandlers;
    readonly socket: FakeMatchSocket;
}

let folder: string;
let siteFolder: string;
let clock: ManualClock;
let children: FakeChildren;
let sockets: FakeMatchSocket[];
let clientsPassedOn: (string | undefined)[];
let site: MatchSite;
let printed: CapturedConsole;
let answersAtOnce: boolean;
let teamScores: (readonly [game: string, report: TeamScoreReport, playerNames: readonly (string | undefined)[]])[];

function writeGame(game: string): void {
    const place = matchServersOf(siteFolder);
    writeBuiltGameWithoutBoards(siteFolder, game);
    writeBuiltFile(siteFolder, game, DATA_FILE, "the arena");
    mkdirSync(place.scriptsFolder, {recursive: true});
    writeFileSync(gameServerScriptIn(place, game), "the server");
}

function rebuild(game: string): void {
    writeBuiltFile(siteFolder, game, DATA_FILE, "the changed arena");
}

function requestOf(path: string, init: RequestInit, {client, headers = {}}: AskSettings): Request {
    const sent = new Headers();
    for (const [name, value] of Object.entries({Host: HOST, Origin: SITE, "X-Forwarded-For": client, ...headers})) if (value !== undefined) sent.set(name, value);
    return new Request(`${SITE}/${path}`, {...init, headers: sent});
}

async function answerTo(path: string, init: RequestInit = {}, settings: AskSettings = {}): Promise<Response> {
    const answer = await site.answer(requestOf(path, init, settings), {peerAddress: PROXY, upgrade: () => new Response("upgraded")});
    if (answer === undefined) throw new Error(`${path} is not answered`);
    return answer;
}

async function versionOf(game: string): Promise<string> {
    return (await (await site.answer(requestOf(matchesPath(game), {}, {}), {peerAddress: PROXY, upgrade: () => undefined}))!.json() as {readonly version: string}).version;
}

function post(path: string, body: BodyInit | undefined, settings: AskSettings = {}): Promise<Response> {
    return answerTo(path, {method: "POST", body}, {...settings, headers: {"Content-Type": JSON_TYPE, ...settings.headers}});
}

async function settleStarts(): Promise<void> {
    await nextTask();
    if (answersAtOnce) children.started.forEach((child, index) => child.listen(FIRST_PORT + index));
}

async function answered(asked: Promise<Response>): Promise<Response> {
    await settleStarts();
    return await asked;
}

async function quickPlay(game: string, settings: AskSettings = {}): Promise<Response> {
    const {mode = COOP, version = await versionOf(game), name} = settings;
    return await answered(post(matchesPath(game), JSON.stringify({mode, version, name}), settings));
}

async function invite(game: string, code: string, settings: AskSettings = {}): Promise<Response> {
    const {version = await versionOf(game), name} = settings;
    return await answered(post(matchPath(game, code), JSON.stringify({version, name}), settings));
}

async function seatOf(asked: Promise<Response>): Promise<MatchSeat> {
    const answer = await asked;
    if (answer.status !== 200) throw new Error(`refused with ${answer.status}: ${await answer.text()}`);
    return await answer.json() as MatchSeat;
}

async function refusalOf(asked: Promise<Response>): Promise<Refusal> {
    const answer = await asked, {error, reason} = await answer.json() as {readonly error: unknown, readonly reason?: string};
    return [typeof error === "string" ? answer.status : -1, reason];
}

async function play(game: string, {code, seat}: Pick<MatchSeat, "code" | "seat">, settings: AskSettings = {}): Promise<PlayingBrowser | Response> {
    const browser = new FakeBrowser();
    let handlers: NetworkTransportHandlers | undefined;
    const answer = await site.answer(requestOf(matchPlayPath(game, code, seat), {}, {...settings, headers: {Upgrade: "websocket", ...settings.headers}}), {
        peerAddress: PROXY,
        upgrade: accept => {
            handlers = accept(browser);
            handlers.opened();
            return undefined;
        },
    });
    return handlers === undefined ? answer! : {browser, handlers, socket: sockets.at(-1)!};
}

async function playing(game: string, seat: MatchSeat): Promise<PlayingBrowser> {
    const player = await play(game, seat);
    if (player instanceof Response) throw new Error(`the socket was refused with ${player.status}`);
    player.socket.open();
    return player;
}

async function socketRefusal(game: string, seat: Pick<MatchSeat, "code" | "seat">, settings: AskSettings = {}): Promise<Refusal> {
    const refused = await play(game, seat, settings);
    return refused instanceof Response ? await refusalOf(Promise.resolve(refused)) : [101, undefined];
}

describe("the matches of a site", () => {
    let stopCapturing: () => Promise<unknown>;

    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-match-site-"));
        siteFolder = join(folder, "site");
        writeGame(TANKS);
        writeGame(SWARM);
        writeBuiltGameWithoutBoards(siteFolder, "marble");
        clock = new ManualClock();
        children = new FakeChildren();
        sockets = [];
        clientsPassedOn = [];
        answersAtOnce = true;
        teamScores = [];
        site = new MatchSite({siteFolder, headers: ISOLATION_HEADERS, clock, keepTeamScore: (...kept) => teamScores.push(kept), startChild: children.start, bodyDeadlineMs: BODY_DEADLINE_MS, openSocket: (port, clientOrNone) => {
            clientsPassedOn.push(clientOrNone);
            const socket = new FakeMatchSocket(port);
            sockets.push(socket);
            return socket;
        }});
        const {promise, resolve} = Promise.withResolvers<void>(), capturing = capturedConsole(captured => {
            printed = captured;
            return promise;
        });
        stopCapturing = () => {
            resolve();
            return capturing;
        };
    });

    afterEach(async () => {
        await stopCapturing();
        rmSync(folder, {recursive: true, force: true});
    });

    test("have addresses of their own and leave the others alone", () => {
        for (const path of ["__online/tanks/matches", "__online/tanks/matches/ABCDEF", "__online/tanks/matches/ABCDEF/play", "__online/Tanks/matches", "__online/tanks/m%61tches"]) expect([path, site.takes(new Request(`${SITE}/${path}`))]).toEqual([path, true]);
        for (const path of ["", "tanks/", "__online/tanks", "__online/tanks/scores/levels/one", "__online/matches", "tanks/matches", "__online/tanks/Matches"]) expect([path, site.takes(new Request(`${SITE}/${path}`))]).toEqual([path, false]);
    });

    test("are offered with the version of the game, by games that have a server", async () => {
        const offer = await answerTo(matchesPath(TANKS)), text = await offer.clone().text();
        expect([offer.status, Object.keys(await offer.json() as object), /^\{"version":"[0-9a-f]{16}"\}$/.test(text)]).toEqual([200, ["version"], true]);
        expect(["Cache-Control", "Cross-Origin-Opener-Policy", "Access-Control-Allow-Origin"].map(name => offer.headers.get(name))).toEqual(["no-store", "same-origin", null]);
        const head = await answerTo(matchesPath(TANKS), {method: "HEAD"});
        expect([head.status, await head.text(), head.headers.get("Content-Length")]).toEqual([200, "", String(text.length)]);
        for (const game of ["marble", "tetris", "Tanks", ".."]) expect([game, await refusalOf(answerTo(matchesPath(encodeURIComponent(game))))]).toEqual([game, [404, undefined]]);
        expect(await refusalOf(post(matchesPath("marble"), JSON.stringify({mode: COOP, version: "a1"})))).toEqual([404, undefined]);
        expect(children.started).toEqual([]);
    });

    test("bring players together, also those who ask while the match still starts", async () => {
        answersAtOnce = false;
        const first = quickPlay(TANKS), second = quickPlay(TANKS);
        await nextTask();
        await nextTask();
        expect(children.started.length).toBe(1);
        clock.pass(MATCH_START_TIMEOUT_MS - 1);
        children.started[0].listen(FIRST_PORT);
        const seats = [await seatOf(first), await seatOf(second), await seatOf(quickPlay(TANKS))];
        expect([new Set(seats.map(({code}) => code)).size, new Set(seats.map(({seat}) => seat)).size, children.started.length]).toEqual([1, seats.length, 1]);
        clock.pass(SEAT_HOLD_MS - 1);
        for (const seat of seats) expect((await playing(TANKS, seat)).socket.port).toBe(FIRST_PORT);
    });

    test("are apart by game and mode, and the fifth player starts another", async () => {
        const seats = [];
        for (let count = 0; count <= MAX_MATCH_PLAYERS; count++) seats.push(await seatOf(quickPlay(TANKS)));
        const codes = seats.map(({code}) => code), [full] = codes;
        expect([new Set(codes.slice(0, MAX_MATCH_PLAYERS)).size, codes[MAX_MATCH_PLAYERS] === full]).toEqual([1, false]);
        const others = [await seatOf(quickPlay(SWARM)), await seatOf(quickPlay(TANKS, {mode: ""}))];
        expect([children.started.length, others.map(({mode}) => mode)]).toEqual([4, [COOP, ""]]);
        expect(await refusalOf(invite(TANKS, full))).toEqual([409, "full"]);
    });

    test("take invited players by their code, in any case, and answer with the mode", async () => {
        const {code} = await seatOf(quickPlay(TANKS, {mode: "versus"})), invited = await seatOf(invite(TANKS, code.toLowerCase()));
        expect([invited.code, invited.mode, children.started.length]).toEqual([code, "versus", 1]);
        for (const wrong of ["ZZZZZZ", "ABC", "ABCDEFG", "OOOOOO", "%00", "__proto__"]) expect([wrong, await refusalOf(invite(TANKS, wrong))]).toEqual([wrong, [404, "ended"]]);
        expect(await refusalOf(invite(SWARM, code))).toEqual([404, "ended"]);
    });

    test("turn away a page of another version", async () => {
        const {code} = await seatOf(quickPlay(TANKS));
        expect(await refusalOf(quickPlay(TANKS, {version: "0123456789abcdef"}))).toEqual([409, "outdated"]);
        expect(await refusalOf(invite(TANKS, code, {version: "0123456789abcdef"}))).toEqual([409, "outdated"]);
    });

    test("of the old version take nobody once the site was built again", async () => {
        const old = await versionOf(TANKS), {code, seat} = await seatOf(quickPlay(TANKS)), player = await playing(TANKS, {code, seat, mode: COOP});
        rebuild(TANKS);
        const next = await seatOf(quickPlay(TANKS));
        expect([next.code === code, children.started.length]).toEqual([false, 2]);
        expect(await refusalOf(invite(TANKS, code))).toEqual([404, "ended"]);
        expect(await refusalOf(invite(TANKS, code, {version: old}))).toEqual([409, "outdated"]);
        expect([player.browser.closes, children.started[0].requests.length]).toEqual([0, 1]);
    });

    test("that start while the site is built again are stopped, and the page told to reload", async () => {
        answersAtOnce = false;
        const asked = quickPlay(TANKS);
        await nextTask();
        rebuild(TANKS);
        children.started[0].listen(FIRST_PORT);
        expect(await refusalOf(asked)).toEqual([409, "outdated"]);
        expect(children.started[0].requests.at(-1)).toEqual(STOP);
    });

    test("are for the site's own pages", async () => {
        const seat = await seatOf(quickPlay(TANKS)), version = await versionOf(TANKS);
        const strangers = [{Origin: undefined}, {Origin: "null"}, {Origin: "https://elsewhere.example"}, {Origin: `${SITE}:8443`}, {Host: "localhost:8080"}, {Host: `x@${HOST}/`}, {Host: "localhost:8080", "X-Forwarded-Host": "elsewhere.example"}];
        for (const headers of strangers) {
            const refusals = [await refusalOf(quickPlay(TANKS, {version, headers})), await refusalOf(invite(TANKS, seat.code, {version, headers})), await socketRefusal(TANKS, seat, {headers})];
            expect([headers, refusals]).toEqual([headers, [[403, undefined], [403, undefined], [403, undefined]]]);
        }
        const {error} = await (await quickPlay(TANKS, {version, headers: {Host: "localhost:8080"}})).json() as {readonly error: string};
        expect([error.includes("Host header"), error.includes("X-Forwarded-Host"), error.includes("localhost")]).toEqual([true, true, false]);
        const tunnel = {Host: "localhost:8080", "X-Forwarded-Host": HOST};
        expect((await quickPlay(TANKS, {headers: tunnel})).status).toBe(200);
        expect(await socketRefusal(TANKS, seat, {headers: tunnel})).toEqual([101, undefined]);
        expect(children.started.length).toBe(1);
    });

    test("take small JSON bodies only", async () => {
        const version = await versionOf(TANKS), path = matchesPath(TANKS), good = JSON.stringify({mode: COOP, version});
        for (const body of ["", "{", "null", "[]", "{}", `{"mode":"coop"}`, `{"version":"${version}"}`, `{"mode":"Co op","version":"${version}"}`, `{"mode":"${"a".repeat(25)}","version":"${version}"}`, `{"mode":1,"version":"${version}"}`, `{"mode":"coop","version":"../${version}"}`, `{"__proto__":${good}}`]) {
            expect([body, await refusalOf(post(path, body))]).toEqual([body, [400, undefined]]);
        }
        expect(await refusalOf(post(path, undefined))).toEqual([400, undefined]);
        expect(await refusalOf(post(path, good, {headers: {"Content-Type": "text/plain"}}))).toEqual([415, undefined]);
        expect(await refusalOf(post(path, good.padEnd(257)))).toEqual([413, undefined]);
        expect(await refusalOf(post(path, "{}", {headers: {"Content-Length": "257"}}))).toEqual([413, undefined]);
        expect(await refusalOf(post(path, new ReadableStream<Uint8Array>({start: controller => controller.enqueue(new TextEncoder().encode("{"))})))).toEqual([408, undefined]);
        expect(children.started).toEqual([]);
        expect((await answered(post(path, good.padEnd(256)))).status).toBe(200);
    });

    test("name the methods they take", async () => {
        for (const [path, method, allowed] of [[matchesPath(TANKS), "DELETE", "GET, HEAD, POST"], [matchPath(TANKS, "ABCDEF"), "GET", "POST"], [matchPlayPath(TANKS, "ABCDEF", WRONG_SEAT), "POST", "GET"], [matchPlayPath(TANKS, "ABCDEF", WRONG_SEAT), "HEAD", "GET"]]) {
            const answer = await answerTo(path, {method});
            expect([path, answer.status, answer.headers.get("Allow")]).toEqual([path, 405, allowed]);
        }
        for (const path of ["__online/tanks/matches/ABCDEF/watch", "__online/tanks/matches/ABCDEF/play/more", "__online/tanks/matches/%zz/%zz"]) expect([path, await refusalOf(answerTo(path))]).toEqual([path, [404, undefined]]);
    });

    test("let a seat in once, within ten seconds, over a socket", async () => {
        const seat = await seatOf(quickPlay(TANKS, {client: CLIENT})), other = await seatOf(quickPlay(SWARM)), late = await seatOf(quickPlay(TANKS));
        for (const [game, wrong] of [[TANKS, {...seat, seat: WRONG_SEAT}], [TANKS, {...seat, seat: ""}], [TANKS, {...seat, seat: seat.seat.toUpperCase().slice(1)}], [TANKS, {...seat, code: "ZZZZZZ"}], [TANKS, {...seat, code: other.code}], [SWARM, seat], [SWARM, {...seat, code: other.code}]] as const) {
            expect([wrong, await socketRefusal(game, wrong)]).toEqual([wrong, [404, "ended"]]);
        }
        expect(await refusalOf(answerTo(matchPlayPath(TANKS, seat.code, seat.seat)))).toEqual([426, undefined]);
        const {handlers, socket, browser} = await playing(TANKS, seat);
        expect(await socketRefusal(TANKS, seat)).toEqual([404, "ended"]);
        handlers.received(Uint8Array.of(7));
        socket.deliver(Uint8Array.of(8).buffer);
        expect([socket.sent, browser.received]).toEqual([[[7]], [[8]]]);
        expect(clientsPassedOn).toEqual([CLIENT]);
        clock.pass(SEAT_HOLD_MS);
        expect(await socketRefusal(TANKS, late)).toEqual([404, "ended"]);
        expect(sockets.length).toBe(1);
    });

    test("free the place of a socket that did not open", async () => {
        const seats = [];
        for (let count = 0; count < MAX_MATCH_PLAYERS; count++) seats.push(await seatOf(quickPlay(TANKS)));
        const [{code, seat}] = seats, failed = await answerTo(matchPlayPath(TANKS, code, seat), {}, {headers: {Upgrade: "websocket"}});
        expect([failed.status, await failed.text(), sockets]).toEqual([200, "upgraded", []]);
        expect((await seatOf(invite(TANKS, code))).code).toBe(code);
        expect(await socketRefusal(TANKS, seats[0])).toEqual([404, "ended"]);
    });

    test("end 15 seconds after their start when nobody comes, and a minute after the last player left", async () => {
        await seatOf(quickPlay(SWARM));
        const player = await playing(TANKS, await seatOf(quickPlay(TANKS))), [unvisited, visited] = children.started;
        clock.pass(UNVISITED_MATCH_MS - 1);
        expect(unvisited.requests.at(-1)?.kind).toBe("start");
        clock.pass(SECOND_MS);
        expect(unvisited.requests.at(-1)).toEqual(STOP);
        clock.pass(EMPTY_MATCH_MS * 2);
        expect(visited.requests.at(-1)?.kind).toBe("start");
        player.handlers.closed("closedByPeer", "");
        clock.pass(EMPTY_MATCH_MS + SECOND_MS);
        expect(visited.requests.at(-1)).toEqual(STOP);
        unvisited.end(EXITED);
        clock.pass(MATCH_STOP_GRACE_MS);
        expect([unvisited.kills, visited.kills]).toEqual([1, 1]);
    });

    test("are at most eight at a time, and one that still stops counts", async () => {
        const seats = [];
        for (let index = 0; index < MAX_MATCHES; index++) seats.push(await seatOf(quickPlay(TANKS, {mode: `mode-${index}`})));
        expect(await refusalOf(quickPlay(TANKS))).toEqual([503, "busy"]);
        expect((await quickPlay(TANKS, {mode: "mode-3"})).status).toBe(200);
        await playing(TANKS, seats[0]);
        clock.pass(UNVISITED_MATCH_MS + SECOND_MS);
        expect(await refusalOf(quickPlay(TANKS))).toEqual([503, "busy"]);
        children.started[1].end(EXITED);
        expect((await quickPlay(TANKS)).status).toBe(200);
    });

    test("limit what one client asks for, starts and holds", async () => {
        const version = await versionOf(TANKS), started: number[] = [];
        for (let index = 0; index <= START_ALLOWANCE.perClient; index++) started.push((await quickPlay(TANKS, {version, client: CLIENT, mode: `mode-${index}`})).status);
        expect(started).toEqual([200, 200, 200, 200, 429]);
        const refused = await quickPlay(TANKS, {version, client: `${OTHER_CLIENT}, ${CLIENT}`, mode: "another"});
        expect([refused.headers.get("Retry-After"), (await refused.json() as {readonly reason: string}).reason]).toEqual(["600", "tooSoon"]);
        for (let held = START_ALLOWANCE.perClient; held < MAX_PLACES_PER_CLIENT; held++) expect((await quickPlay(TANKS, {version, client: CLIENT, mode: `mode-${held % START_ALLOWANCE.perClient}`})).status).toBe(200);
        const crowded = await quickPlay(TANKS, {version, client: CLIENT, mode: "mode-1"});
        expect([crowded.status, crowded.headers.get("Retry-After")]).toEqual([429, "10"]);
        expect((await quickPlay(TANKS, {version, client: OTHER_CLIENT, mode: "mode-1"})).status).toBe(200);
        clock.pass(SEAT_HOLD_MS);
        const asked: number[] = [];
        for (let index = 0; index < LOOKUP_ALLOWANCE.perClient; index++) asked.push((await answerTo(matchesPath(TANKS), {}, {client: CLIENT})).status);
        expect([asked.includes(200), asked.at(-1)]).toEqual([true, 429]);
        expect(await refusalOf(invite(TANKS, "ZZZZZZ", {version, client: CLIENT}))).toEqual([429, "tooSoon"]);
        expect((await answerTo(matchesPath(TANKS), {}, {client: OTHER_CLIENT})).status).toBe(200);
    });

    test("limit all clients together, also those a tunnel does not name", async () => {
        const version = await versionOf(TANKS);
        let started = 0;
        for (let index = 0; index <= START_ALLOWANCE.total; index++) {
            const answer = await quickPlay(TANKS, {version, mode: `mode-${index}`});
            if (answer.status === 200) started++;
            else expect(await refusalOf(Promise.resolve(answer))).toEqual([429, "tooSoon"]);
            children.started.at(-1)!.end(EXITED);
        }
        expect(started).toBe(START_ALLOWANCE.total);
        for (let index = 0; index < LOOKUP_ALLOWANCE.total; index++) await answerTo(matchesPath(TANKS));
        expect(await refusalOf(answerTo(matchesPath(TANKS), {}, {client: CLIENT}))).toEqual([429, "tooSoon"]);
    });

    test("that crash let their players go, and three crashes pause the game for five minutes", async () => {
        for (let crash = 0; crash < 3; crash++) {
            const player = await playing(TANKS, await seatOf(quickPlay(TANKS))), child = children.started.at(-1)!;
            child.lastErrors = Promise.resolve("a bug");
            child.end(crash === 0 ? KILLED : BROKE_DOWN);
            expect([crash, player.browser.closes, player.socket.closeCodes]).toEqual([crash, 1, [1000]]);
        }
        expect(await refusalOf(quickPlay(TANKS))).toEqual([503, "failed"]);
        expect((await quickPlay(SWARM)).status).toBe(200);
        expect((await answerTo(matchesPath(TANKS))).status).toBe(200);
        clock.pass(CRASH_PAUSE_MS);
        expect((await quickPlay(TANKS)).status).toBe(200);
        expect([printed.errors.filter(line => line.startsWith("a match of tanks crashed: ")).length, printed.errors.filter(line => line.endsWith("a bug")).length, printed.errors.filter(line => line.startsWith("tanks starts no matches for 5 minutes")).length]).toEqual([3, 3, 1]);
    });

    test("that drop a player take nobody before their process is gone", async () => {
        const seat = await seatOf(quickPlay(TANKS)), player = await playing(TANKS, seat);
        player.socket.drop();
        expect(await refusalOf(invite(TANKS, seat.code))).toEqual([404, "ended"]);
        const other = await seatOf(quickPlay(TANKS));
        expect([other.code === seat.code, children.started.length]).toEqual([false, 2]);
        children.started[0].end(KILLED);
        expect((await seatOf(quickPlay(TANKS))).code).toBe(other.code);
    });

    test("that drop players take seats again after the answer to a later question, and keep the others", async () => {
        const seats = [];
        for (let count = 0; count < 3; count++) seats.push(await seatOf(quickPlay(TANKS)));
        const [first, second, staying] = [await playing(TANKS, seats[0]), await playing(TANKS, seats[1]), await playing(TANKS, seats[2])], [{code}] = seats, [child] = children.started;
        child.residentBytesOrFrozen = undefined;
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS);
        first.socket.drop();
        second.socket.drop();
        child.showAlive();
        expect(await refusalOf(invite(TANKS, code))).toEqual([404, "ended"]);
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS);
        expect(await refusalOf(invite(TANKS, code))).toEqual([404, "ended"]);
        child.showAlive();
        expect([(await seatOf(invite(TANKS, code))).code, (await seatOf(quickPlay(TANKS))).code]).toEqual([code, code]);
        expect([staying.browser.closes, children.started.length]).toEqual([0, 1]);
    });

    test("that a player leaves, or that close a player's socket on purpose, still take seats", async () => {
        const seats = [await seatOf(quickPlay(TANKS)), await seatOf(quickPlay(TANKS))], leaving = await playing(TANKS, seats[0]), sentAway = await playing(TANKS, seats[1]);
        leaving.handlers.closed("closedByPeer", "");
        leaving.socket.drop();
        sentAway.socket.closeWith(1000);
        expect([(await seatOf(invite(TANKS, seats[0].code))).code, (await seatOf(quickPlay(TANKS))).code]).toEqual([seats[0].code, seats[0].code]);
    });

    test("that can't start or never answer are refused to everybody who waits", async () => {
        answersAtOnce = false;
        const silent = [quickPlay(TANKS), quickPlay(TANKS)];
        await nextTask();
        await nextTask();
        clock.pass(MATCH_START_TIMEOUT_MS);
        for (const asked of silent) expect(await refusalOf(asked)).toEqual([503, "failed"]);
        children.started[0].end(KILLED);
        const broken = quickPlay(TANKS);
        await nextTask();
        children.started[1].end(BROKE_DOWN);
        expect(await refusalOf(broken)).toEqual([503, "failed"]);
        site = new MatchSite({siteFolder, headers: {}, clock, keepTeamScore: () => undefined, startChild: () => {
            throw new Error("no more processes");
        }});
        expect(await refusalOf(quickPlay(TANKS))).toEqual([503, "failed"]);
        expect(printed.errors.at(-1)).toBe("a match of tanks crashed: no more processes (0 running)");
    });

    test("that give no sign of life are ended for everybody in them, before their process is gone", async () => {
        const seats = [await seatOf(quickPlay(TANKS)), await seatOf(quickPlay(TANKS))], player = await playing(TANKS, seats[0]), waiting = await play(TANKS, seats[1]) as PlayingBrowser;
        children.started[0].residentBytesOrFrozen = undefined;
        clock.pass(MATCH_ANSWER_TIMEOUT_MS);
        expect([player.browser.closes, waiting.browser.closes, children.started[0].kills]).toEqual([0, 1, 0]);
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS + MATCH_SILENCE_MS - MATCH_ANSWER_TIMEOUT_MS);
        expect([player.browser.closes, children.started[0].kills]).toEqual([1, 1]);
        expect(await refusalOf(invite(TANKS, seats[0].code))).toEqual([404, "ended"]);
        children.started[0].end(KILLED);
        expect(printed.errors[0].startsWith("a match of tanks crashed: ")).toBe(true);
    });

    test("say goodbye and stop with the site, which starts no more", async () => {
        const player = await playing(TANKS, await seatOf(quickPlay(TANKS))), closing = site.close(), [child] = children.started;
        let hasClosed = false;
        void closing.then(() => hasClosed = true);
        await nextTask();
        expect([player.browser.closes, child.requests.at(-1), hasClosed]).toEqual([1, STOP, false]);
        expect(await refusalOf(quickPlay(TANKS))).toEqual([503, "failed"]);
        child.end(EXITED);
        await closing;
        site.kill();
        expect([children.started.length, child.kills]).toEqual([1, 0]);
    });

    test("hold up the site's end for three seconds at most", async () => {
        await seatOf(quickPlay(TANKS));
        let hasClosed = false;
        void site.close().then(() => hasClosed = true);
        clock.pass(SITE_END_LIMIT_MS - 1);
        await nextTask();
        expect([hasClosed, children.started[0].kills]).toEqual([false, 1]);
        clock.pass(1);
        await nextTask();
        expect(hasClosed).toBe(true);
    });

    test("are killed when the site exits, also those that still start or stop", async () => {
        await seatOf(quickPlay(TANKS));
        answersAtOnce = false;
        void quickPlay(SWARM);
        await nextTask();
        site.kill();
        expect(children.started.map(({kills}) => kills)).toEqual([1, 1]);
    });

    test("are logged by game and number, without anything about players", async () => {
        const seat = await seatOf(quickPlay(TANKS, {client: CLIENT, mode: "secret-mode"}));
        await playing(TANKS, seat);
        children.started[0].end(EXITED);
        expect([printed.logs, printed.errors, printed.warnings]).toEqual([["a match of tanks started (1 running)", "a match of tanks ended (0 running)"], [], []]);
    });

    test("report a team's score with the names of those who play, however they came and in the order in which they joined", async () => {
        const first = await seatOf(quickPlay(TANKS, {name: " <Mia> "})), invited = await seatOf(invite(TANKS, first.code, {name: "Tom, Ida"})), nameless = await seatOf(quickPlay(TANKS, {name: 5}));
        await seatOf(quickPlay(TANKS, {name: "Waiting"}));
        const tom = await playing(TANKS, invited);
        await playing(TANKS, first);
        await playing(TANKS, nameless);
        const [child] = children.started, report = {group: "coop", board: "hard", score: 700, details: {wave: 3}};
        child.report(TEAM_SCORE);
        tom.handlers.closed("closedByPeer", "");
        clock.pass(TEAM_SCORE_INTERVAL_MS);
        child.report(TEAM_SCORE);
        expect(teamScores).toEqual([[TANKS, report, ["Tom Ida", "Mia", undefined]], [TANKS, report, ["Mia", undefined]]]);
        expect([...printed.logs, ...printed.errors, ...printed.warnings]).toEqual(["a match of tanks started (1 running)"]);
    });

    test("report no players any more once they are stopped", async () => {
        for (const name of ["Mia", "Tom"]) await playing(TANKS, await seatOf(quickPlay(TANKS, {name})));
        void site.close();
        children.started[0].report(TEAM_SCORE);
        expect(teamScores.map(([, , playerNames]) => playerNames)).toEqual([[]]);
    });
});
