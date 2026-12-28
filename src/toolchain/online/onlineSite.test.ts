import {existsSync, mkdirSync, mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {leaderboardPath, MAX_SCORE_BODY_BYTES, onlineOfferPath} from "../../engine/leaderboards";
import type {LeaderboardPage} from "../../engine/leaderboards";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {ISOLATION_HEADERS} from "../../hosts/desktop";
import {writeBuiltGame, writeBuiltGameWithoutBoards} from "../testing/builtGame";
import {OnlineSite} from "./onlineSite";
import {MOST_KEPT_ROWS, scoresFileIn} from "./scoreStore";

const SITE = "https://games.example";
const PROXY = "127.0.0.1";
const GAME = "marble";
const LEVELS = {id: "levels", best: "Lowest", min: 1, max: 600000, details: [{id: "falls", max: 99}], boards: ["one", "two"]};
const TEAMS = {id: "coop", players: "Team", best: "Highest", min: 1, max: 1000, details: [{id: "wave", max: 50}], boards: ["hard"]};
const TEAM_SCORE = {group: "coop", board: "hard", score: 700, details: {wave: 3}};
const TEAM_BOARD = `/${leaderboardPath(GAME, TEAM_SCORE)}`;
const BOARD = `/${leaderboardPath(GAME, {group: "levels", board: "one"})}`;
const OFFER = `/${onlineOfferPath(GAME)}`;
const JSON_TYPE = "application/json";
const DETAILS = {falls: 2};
const BODY_DEADLINE_MS = 40;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const NEW_NAMES_PER_CLIENT = 8;
const POSTS_PER_CLIENT = 60;
const READS_PER_CLIENT = 120;

interface PostSettings {
    readonly client?: string;
    readonly path?: string;
    readonly headers?: Readonly<Record<string, string>>;
}

let base: string;
let siteFolder: string;
let dataFolder: string;
let nowMs: number;
let online: OnlineSite;

async function answerTo(path: string, init: RequestInit = {}, client?: string): Promise<Response> {
    const headers = new Headers(init.headers);
    if (client !== undefined) headers.set("X-Forwarded-For", client);
    const answer = await online.answer(new Request(SITE + path, {...init, headers}), PROXY);
    if (answer === undefined) throw new Error(`${path} is not answered`);
    return answer;
}

function postBody(body: BodyInit | undefined, {client, path = BOARD, headers = {"Content-Type": JSON_TYPE}}: PostSettings = {}): Promise<Response> {
    return answerTo(path, {method: "POST", body, headers}, client);
}

function post(name: string, score: unknown, settings: PostSettings = {}): Promise<Response> {
    return postBody(JSON.stringify({name, score, details: DETAILS}), settings);
}

async function pageAt(path: string): Promise<LeaderboardPage> {
    return await (await answerTo(path)).json() as LeaderboardPage;
}

async function expectRefused(answer: Response, status: number, label = ""): Promise<void> {
    const body = await answer.json() as {readonly error: string};
    expect([label, answer.status, Object.keys(body), typeof body.error]).toEqual([label, status, ["error"], "string"]);
}

function streamOf(chunks: readonly (string | Uint8Array)[], end: "close" | "stayOpen" | "fail", onCancel: () => void = () => undefined): ReadableStream<Uint8Array> {
    const left = chunks.map(chunk => typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk);
    return new ReadableStream<Uint8Array>({
        pull(controller) {
            const chunk = left.shift();
            if (chunk !== undefined) controller.enqueue(chunk);
            else if (end === "close") controller.close();
            else if (end === "fail") controller.error(new Error("the connection was lost"));
            else return new Promise<void>(() => undefined);
        },
        cancel: onCancel,
    });
}

describe("online scores over HTTP", () => {
    beforeEach(() => {
        base = mkdtempSync(join(tmpdir(), "jsengine-online-site-"));
        siteFolder = join(base, "site");
        dataFolder = join(base, "data");
        writeBuiltGame(siteFolder, GAME, [LEVELS]);
        writeBuiltGameWithoutBoards(siteFolder, "swarm");
        nowMs = 0;
        online = new OnlineSite({siteFolder, dataFolder, headers: ISOLATION_HEADERS, now: () => nowMs, bodyDeadlineMs: BODY_DEADLINE_MS});
    });

    afterEach(() => {
        online.close();
        rmSync(base, {recursive: true, force: true});
    });

    test("other paths are left to the site", async () => {
        for (const path of ["/", "/marble/", "/__online", "/__onlinex/marble", "/marble/__online/marble", "//__online/marble", "/%zz/marble", "/__online/../marble/"]) {
            expect([path, await online.answer(new Request(SITE + path), PROXY)]).toEqual([path, undefined]);
        }
    });

    test("a game offers leaderboards when it declares some", async () => {
        expect(await (await answerTo(OFFER)).json()).toEqual({format: "jsengine-online", version: 1, leaderboards: true});
        expect(await (await answerTo("/__online/swarm")).json()).toEqual({format: "jsengine-online", version: 1, leaderboards: false});
        await expectRefused(await answerTo("/__online/tetris"), 404);
    });

    test("a kept score comes back in the page of its board only", async () => {
        const kept = await post("Mia", 4200), mia = {place: 1, name: "Mia", score: 4200, details: DETAILS};
        expect([kept.status, await kept.json()]).toEqual([200, {count: 1, rows: [mia], own: mia}]);
        expect(await pageAt(BOARD)).toEqual({count: 1, rows: [mia]});
        expect(await pageAt(`${BOARD}?name=MIA`)).toEqual({count: 1, rows: [mia], own: mia});
        expect(await pageAt("/__online/marble/scores/levels/two?name=Mia")).toEqual({count: 0, rows: []});
    });

    test("a name that cannot be used reads as no name", async () => {
        await post("Mia", 4200);
        for (const name of ["", "%20", "...", "%F0%9F%98%80", "%ff", "%00", "a&name=Mia"]) expect([name, (await pageAt(`${BOARD}?name=${name}`)).own]).toEqual([name, undefined]);
        for (const name of ["Mia", "%20mia%20", "M%69a", "Mia&name=Tom"]) expect([name, (await pageAt(`${BOARD}?name=${name}`)).own?.name]).toEqual([name, "Mia"]);
    });

    test("HEAD answers like GET without a body", async () => {
        for (const [path, status] of [[OFFER, 200], [BOARD, 200], ["/__online/tetris", 404]] as const) {
            const get = await answerTo(path), head = await answerTo(path, {method: "HEAD"});
            expect([path, head.status, await head.text(), head.headers.get("Content-Type"), head.headers.get("Content-Length")]).toEqual([path, status, "", JSON_TYPE, String((await get.text()).length)]);
        }
    });

    test("every answer has the site's headers, is not stored and allows no other site", async () => {
        for (const answer of [await answerTo(OFFER), await post("Mia", 1), await answerTo("/__online/tetris"), await answerTo(BOARD, {method: "OPTIONS"})]) {
            expect(["Content-Type", "Cache-Control", "X-Content-Type-Options", "Cross-Origin-Opener-Policy", "Cross-Origin-Embedder-Policy", "Access-Control-Allow-Origin"].map(name => answer.headers.get(name)))
                .toEqual([JSON_TYPE, "no-store", "nosniff", "same-origin", "require-corp", null]);
        }
    });

    test("paths that name no board are not found, however they are written", async () => {
        const paths = [
            "/__online/", "/__online/marble/", "/__online/Marble", "/__online/marble/scores", "/__online/marble/scores/levels", "/__online/marble/scores/levels/", "/__online/marble/scores/levels/three",
            "/__online/marble/scores/stages/one", "/__online/marble/Scores/levels/one", "/__online/marble/scores/levels/one/", "/__online/marble/scores/levels/one/more", "/__online//marble/scores/levels/one",
            "/__online/marble/scores/levels%2Fone", "/__online/marble%2Fscores/levels/one", "/__online/marble/scores/levels/one%2F", "/__online/marble/scores/levels/%zz", "/__online/%ff", "/__online/%2e%2e%2fmarble",
            "/__online/marble%00", "/__online/marble%0A", "/__online/marble/scores/levels/one%00", "/__online/marble/scores/levels/%256Fne", "/__online/marble/scores/__proto__/constructor", "/__online/__proto__", `/__online/${"a".repeat(5000)}`,
        ];
        for (const path of paths) await expectRefused(await answerTo(path, {}, "203.0.113.1"), 404, path);
        for (const path of ["/__online/marble/scores/levels/%6Fne", "/%5F%5Fonline/m%61rble/scores/levels/one"]) expect([path, (await answerTo(path)).status]).toEqual([path, 200]);
        await expectRefused(await post("Mia", 1, {path: "/__online/marble/scores/levels/three"}), 404);
        await expectRefused(await post("Mia", 1, {path: "/__online/swarm/scores/levels/one"}), 404);
        expect(existsSync(dataFolder)).toBe(false);
    });

    test("other methods are refused with the ones that work", async () => {
        for (const method of ["PUT", "DELETE", "PATCH", "OPTIONS"]) {
            const board = await answerTo(BOARD, {method});
            expect([method, board.headers.get("Allow")]).toEqual([method, "GET, HEAD, POST"]);
            await expectRefused(board, 405, method);
        }
        const offer = await postBody("{}", {path: OFFER});
        expect(offer.headers.get("Allow")).toBe("GET, HEAD");
        await expectRefused(offer, 405);
    });

    test("a score must be sent as JSON", async () => {
        const body = JSON.stringify({name: "Mia", score: 1, details: DETAILS});
        for (const type of ["text/plain", "text/plain; application/json", "application/x-www-form-urlencoded", "application/jsonp", "application/json, text/plain", ""]) await expectRefused(await postBody(body, {headers: {"Content-Type": type}}), 415, type);
        for (const type of [JSON_TYPE, "application/json; charset=utf-8", "Application/JSON ;charset=UTF-8"]) expect([type, (await postBody(body, {headers: {"Content-Type": type}})).status]).toEqual([type, 200]);
    });

    test("scores the board does not take are refused", async () => {
        const bodies = [
            "", "{", "null", "[]", "1", `"Mia"`, "{}", `{"name":"Mia","score":1}`, `{"name":"Mia","score":0,"details":{"falls":2}}`, `{"name":"Mia","score":600001,"details":{"falls":2}}`,
            `{"name":"Mia","score":1.5,"details":{"falls":2}}`, `{"name":"Mia","score":"1","details":{"falls":2}}`, `{"name":"Mia","score":1e999,"details":{"falls":2}}`, `{"name":"Mia","score":1,"details":{"falls":100}}`,
            `{"name":"Mia","score":1,"details":{"falls":2,"more":1}}`, `{"name":"Mia","score":1,"details":{"__proto__":{"falls":2}}}`, `{"name":"Mia","score":1,"details":{"__proto__":2}}`, `{"name":"Mia","score":1,"details":[2]}`,
            `{"__proto__":{"name":"Mia","score":1,"details":{"falls":2}}}`, `{"name":"...","score":1,"details":{"falls":2}}`, `{"name":7,"score":1,"details":{"falls":2}}`,
        ];
        for (const body of bodies) await expectRefused(await postBody(body), 400, body);
        await expectRefused(await postBody(Uint8Array.of(...new TextEncoder().encode(`{"name":"Mi`), 0xff, ...new TextEncoder().encode(`","score":1,"details":{"falls":2}}`))), 400);
        await expectRefused(await postBody(undefined), 400);
        expect(existsSync(dataFolder)).toBe(false);
        const extra = await postBody(`{"name":" Mia\\u0007 ","score":1,"details":{"falls":2},"__proto__":{"admin":true},"place":-1}`);
        expect((await extra.json() as LeaderboardPage).rows).toEqual([{place: 1, name: "Mia", score: 1, details: DETAILS}]);
    });

    test("a body above the limit is refused, by its announced length and while it is read", async () => {
        const fitting = JSON.stringify({name: "Mia", score: 1, details: DETAILS}).padEnd(MAX_SCORE_BODY_BYTES);
        expect((await postBody(fitting)).status).toBe(200);
        await expectRefused(await postBody(`${fitting} `), 413);
        await expectRefused(await postBody("{}", {headers: {"Content-Type": JSON_TYPE, "Content-Length": String(MAX_SCORE_BODY_BYTES + 1)}}), 413);
        await expectRefused(await postBody(`${fitting} `, {headers: {"Content-Type": JSON_TYPE, "Content-Length": "2"}}), 413);
        let isCancelled = false;
        const endless = streamOf([fitting, " ", "never read"], "stayOpen", () => isCancelled = true);
        await expectRefused(await postBody(endless), 413);
        expect(isCancelled).toBe(true);
    });

    test("a body without an announced length is read in parts", async () => {
        const text = JSON.stringify({name: "Mia", score: 1, details: DETAILS});
        expect((await postBody(streamOf([...text], "close"))).status).toBe(200);
        await expectRefused(await postBody(streamOf([text.slice(0, 5)], "fail")), 400);
    });

    test("a body that does not arrive in time is given up", async () => {
        let isCancelled = false;
        const answer = await postBody(streamOf([`{"name":`], "stayOpen", () => isCancelled = true));
        await expectRefused(answer, 408);
        expect([answer.headers.get("Connection"), isCancelled]).toEqual(["close", true]);
    });

    test("each client behind the proxy has its own limit, and refusals say how long to wait", async () => {
        const mia = "198.51.100.1", tom = "198.51.100.2";
        for (let index = 0; index < POSTS_PER_CLIENT; index++) expect((await post("Mia", 5000 - index, {client: mia})).status).toBe(200);
        nowMs += MINUTE_MS / 4;
        const refused = await post("Mia", 1, {client: `203.0.113.99, ${mia}`});
        expect(refused.headers.get("Retry-After")).toBe("45");
        await expectRefused(refused, 429);
        expect((await post("Tom", 1, {client: tom})).status).toBe(200);
        expect((await answerTo(BOARD, {}, mia)).status).toBe(200);
        for (let index = 1; index < READS_PER_CLIENT; index++) await answerTo(OFFER, {}, mia);
        expect((await answerTo(BOARD, {}, mia)).status).toBe(429);
        nowMs += MINUTE_MS;
        expect((await post("Mia", 1, {client: mia})).status).toBe(200);
    });

    test("a client brings eight new names an hour, and only usable scores count", async () => {
        const client = "198.51.100.1";
        for (let index = 0; index < 20; index++) await post(`Bad${index}`, -1, {client});
        for (let index = 0; index < NEW_NAMES_PER_CLIENT; index++) expect((await post(`New${index}`, 10, {client})).status).toBe(200);
        const refused = await post("Another", 10, {client});
        expect(refused.headers.get("Retry-After")).toBe(String(HOUR_MS / 1000));
        await expectRefused(refused, 429);
        expect((await post("NEW3", 9, {client})).status).toBe(200);
        expect((await post("Another", 10, {client: "198.51.100.2"})).status).toBe(200);
        expect((await pageAt(BOARD)).count).toBe(NEW_NAMES_PER_CLIENT + 1);
    });

    test("scores outside a full board do not count as new names", async () => {
        for (let index = 0; index < MOST_KEPT_ROWS; index++) {
            if (index % NEW_NAMES_PER_CLIENT === 0) nowMs += HOUR_MS;
            expect((await post(`P${index}`, 10, {client: `198.51.100.${index % 200}`})).status).toBe(200);
        }
        for (let index = 0; index <= NEW_NAMES_PER_CLIENT; index++) expect((await post(`Late${index}`, 11, {client: "203.0.113.1"})).status).toBe(200);
        expect((await pageAt(BOARD)).count).toBe(MOST_KEPT_ROWS);
    });

    test("a store that fails answers one sentence and is logged once, without anything from the request", async () => {
        mkdirSync(scoresFileIn(dataFolder), {recursive: true});
        const {errors} = await capturedConsole(async () => {
            await expectRefused(await post("Secretive", 77), 503);
            await expectRefused(await post("Secretive", 77), 503);
            const read = await answerTo(`${BOARD}?name=Secretive`);
            expect((await read.clone().text()).includes("sqlite")).toBe(false);
            await expectRefused(read, 503);
        });
        expect([errors.length, errors.some(error => error.includes("Secretive") || error.includes("77"))]).toEqual([1, false]);
        rmSync(dataFolder, {recursive: true});
        expect((await post("Mia", 1)).status).toBe(200);
    });

    test("a team's score is kept with the names of its players, and read like any other", async () => {
        writeBuiltGame(siteFolder, GAME, [LEVELS, TEAMS]);
        online.keepTeamScore(GAME, TEAM_SCORE, ["Tom", undefined, "Mia"]);
        online.keepTeamScore(GAME, {...TEAM_SCORE, score: 600}, ["mia", "tom"]);
        const row = {place: 1, name: "Tom, Mia", score: 700, details: {wave: 3}};
        expect([await pageAt(TEAM_BOARD), await pageAt(`${TEAM_BOARD}?name=MIA`), await pageAt(`${TEAM_BOARD}?name=Ida`)]).toEqual([{count: 1, rows: [row]}, {count: 1, rows: [row], own: row}, {count: 1, rows: [row]}]);
    });

    test("a team's score that doesn't fit is dropped without a word", async () => {
        writeBuiltGame(siteFolder, GAME, [LEVELS, TEAMS]);
        const team = ["Tom", "Mia"], long = "x".repeat(1_000_000), nested = {wave: {wave: 3}} as unknown as Record<string, number>;
        const {logs, warnings, errors} = await capturedConsole(async () => {
            const wrong = [
                {score: 0}, {score: 1001}, {score: Number.NaN}, {details: {}}, {details: {wave: 51}}, {details: {wave: 3, more: 1}}, {details: nested}, {board: "easy"}, {board: long}, {group: long}, {group: "__proto__", board: "constructor"},
                {group: "levels", board: "one", details: DETAILS},
            ];
            for (const change of wrong) online.keepTeamScore(GAME, {...TEAM_SCORE, ...change}, team);
            for (const names of [[], ["Mia"], [undefined, undefined], ["...", ""]]) online.keepTeamScore(GAME, TEAM_SCORE, names);
            for (const game of ["swarm", "tetris", "../marble", long]) online.keepTeamScore(game, TEAM_SCORE, team);
        });
        expect([logs, warnings, errors, existsSync(dataFolder)]).toEqual([[], [], [], false]);
    });

    test("a page can't post to a team's board", async () => {
        writeBuiltGame(siteFolder, GAME, [LEVELS, TEAMS]);
        for (const name of ["Mia", "Mia, Tom"]) await expectRefused(await postBody(JSON.stringify({...TEAM_SCORE, name}), {path: TEAM_BOARD}), 404, name);
        expect(await pageAt(TEAM_BOARD)).toEqual({count: 0, rows: []});
    });

    test("a store that fails never reaches the match, and is logged once without names or scores", async () => {
        writeBuiltGame(siteFolder, GAME, [LEVELS, TEAMS]);
        mkdirSync(scoresFileIn(dataFolder), {recursive: true});
        const {errors} = await capturedConsole(async () => {
            for (let count = 0; count < 100; count++) online.keepTeamScore(GAME, TEAM_SCORE, ["Secretive", "Mia"]);
        });
        expect([errors.length, errors.some(error => ["Secretive", "Mia", "700"].some(part => error.includes(part)))]).toEqual([1, false]);
        rmSync(dataFolder, {recursive: true});
        online.keepTeamScore(GAME, TEAM_SCORE, ["Secretive", "Mia"]);
        expect((await pageAt(TEAM_BOARD)).count).toBe(1);
    });

    test("a rebuilt game answers with its new boards", async () => {
        await post("Mia", 4200);
        writeBuiltGame(siteFolder, GAME, [{...LEVELS, boards: ["one", "two", "three"]}]);
        expect((await post("Mia", 1, {path: "/__online/marble/scores/levels/three"})).status).toBe(200);
        writeBuiltGameWithoutBoards(siteFolder, GAME);
        expect(await (await answerTo(OFFER)).json()).toEqual({format: "jsengine-online", version: 1, leaderboards: false});
        await expectRefused(await answerTo(BOARD), 404);
    });
});
