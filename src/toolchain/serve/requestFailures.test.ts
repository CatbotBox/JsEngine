import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {connect} from "net";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {hasFeature} from "../../engine/platform";
import {builtSiteResponder} from "./builtSiteResponder";
import {answeringPlainPaths, answeringReadableAddresses, PLAIN_FAILURE_ANSWERS} from "./requestFailures";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const CLOSE_CONNECTIONS = true;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_INTERNAL_ERROR = 500;
const LONG_NAME_CHARACTERS = 9000;
const FAILING_PATH = "/fails";
const SOURCE_WORD = "thrownForTheTest";
const PAGE_TEXT = "the game page";
const UNREADABLE_PATHS = ["/%zz", "/%", "/%ff", "/game/%c3%28", "/%zz/"];
const ODD_PATHS = ["/%00", "/game%00/", `/${"a".repeat(LONG_NAME_CHARACTERS)}`, "/..%2f..%2fetc%2fpasswd", "/game/index.html/"];
const UNREADABLE_HOSTS = ["", "a b", "[", "x:99999", "%zz"];

const NO_SOCKETS = {message: (): void => {}};

let folder: string;
let served: Bun.Server;

function thrownForTheTest(): never {
    throw new Error(SOURCE_WORD);
}

async function answerTo(path: string): Promise<{readonly status: number, readonly text: string}> {
    const response = await fetch(`http://${LOOPBACK}:${served.port}${path}`);
    return {status: response.status, text: await response.text()};
}

function rawAnswerToHost(host: string): Promise<string> {
    return new Promise((resolve, reject) => {
        let answer = "";
        const socket = connect(served.port!, LOOPBACK, () => socket.write(`GET / HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`));
        socket.on("data", (bytes: Buffer) => answer += bytes.toString());
        socket.on("error", reject);
        socket.on("close", () => resolve(answer));
    });
}

if (hasFeature("bun")) describe("requests the site server cannot answer", () => {
    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-request-failures-"));
        mkdirSync(join(folder, "game"));
        writeFileSync(join(folder, "game", "index.html"), PAGE_TEXT);
        const respond = builtSiteResponder(folder, {});
        served = Bun.serve({
            ...PLAIN_FAILURE_ANSWERS,
            port: ANY_FREE_PORT,
            hostname: LOOPBACK,
            fetch: answeringReadableAddresses(async request => new URL(request.url).pathname === FAILING_PATH ? thrownForTheTest() : await respond(request)),
            websocket: NO_SOCKETS,
        });
    });

    afterEach(() => {
        void served.stop(CLOSE_CONNECTIONS);
        rmSync(folder, {recursive: true, force: true});
    });

    test("an address that does not decode, or names no file, is not found", async () => {
        const {errors} = await capturedConsole(async () => {
            for (const path of [...UNREADABLE_PATHS, ...ODD_PATHS]) expect((await answerTo(path)).status).toBe(HTTP_NOT_FOUND);
            expect(await answerTo("/game/")).toEqual({status: HTTP_OK, text: PAGE_TEXT});
        });
        expect(errors).toEqual([]);
    });

    test("a request whose host cannot be read is refused", async () => {
        const {errors} = await capturedConsole(async () => {
            for (const host of UNREADABLE_HOSTS) expect((await rawAnswerToHost(host)).includes(` ${HTTP_BAD_REQUEST} `)).toBe(true);
        });
        expect(errors).toEqual([]);
    });

    test("a failure answers one sentence without source or error text, and the server's own log has the error", async () => {
        const {errors} = await capturedConsole(async () => {
            expect(await answerTo(FAILING_PATH)).toEqual({status: HTTP_INTERNAL_ERROR, text: "The server could not answer this request"});
        });
        expect(errors).toEqual([`a request failed: Error: ${SOURCE_WORD}`]);
    });

    test("a file that disappears while it is asked for answers the same sentence", async () => {
        const missing = Bun.serve({...PLAIN_FAILURE_ANSWERS, port: ANY_FREE_PORT, hostname: LOOPBACK, fetch: () => new Response(Bun.file(join(folder, "gone.js")))});
        const {errors} = await capturedConsole(async () => {
            const response = await fetch(`http://${LOOPBACK}:${missing.port}/`);
            expect(response.status).toBe(HTTP_INTERNAL_ERROR);
            expect(await response.text()).toBe("The server could not answer this request");
        });
        expect(errors.length).toBe(1);
        void missing.stop(CLOSE_CONNECTIONS);
    });
});

describe("a path that hides where it leads", () => {
    test("reaches no part of the server", async () => {
        const reached: string[] = [], answer = answeringPlainPaths(async (request: Request) => {
            reached.push(new URL(request.url).pathname);
            return new Response(PAGE_TEXT);
        });
        for (const path of ["/app%2f../online/x", "/app%2F%2e%2e%2Fonline/x", "/app/x/..%5c..%5conline/h", "/app/%00"]) expect([path, (await answer(new Request(`http://games.example${path}`), undefined))!.status]).toEqual([path, HTTP_NOT_FOUND]);
        expect(reached).toEqual([]);
        expect((await answer(new Request("http://games.example/game/a%20b..c.png"), undefined))!.status).toBe(HTTP_OK);
    });
});
