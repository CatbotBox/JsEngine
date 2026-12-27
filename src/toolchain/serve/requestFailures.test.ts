import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {connect} from "net";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {consoleOverride} from "../../engine/debugging/consoleOverride";
import {errorText} from "../../engine/debugging/errorText";
import {originalConsole} from "../../engine/debugging/originalConsole";
import {hasFeature} from "../../engine/platform";
import {builtSiteResponder} from "./builtSiteResponder";
import {answeringReadableAddresses, PLAIN_FAILURE_ANSWERS} from "./requestFailures";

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
let logged: unknown[][];
let recorder: Console;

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
        logged = [];
        recorder = Object.create(originalConsole) as Console;
        recorder.error = (...values) => void logged.push(values);
        consoleOverride.removeConsoleEventListener(originalConsole);
        consoleOverride.addConsoleEventListener(recorder);
        served = Bun.serve({
            ...PLAIN_FAILURE_ANSWERS,
            port: ANY_FREE_PORT,
            hostname: LOOPBACK,
            fetch: answeringReadableAddresses(async request => new URL(request.url).pathname === FAILING_PATH ? thrownForTheTest() : await respond(request)),
            websocket: NO_SOCKETS,
        });
    });

    afterEach(() => {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
        void served.stop(CLOSE_CONNECTIONS);
        rmSync(folder, {recursive: true, force: true});
    });

    test("an address that does not decode, or names no file, is not found", async () => {
        for (const path of [...UNREADABLE_PATHS, ...ODD_PATHS]) expect((await answerTo(path)).status).toBe(HTTP_NOT_FOUND);
        expect(await answerTo("/game/")).toEqual({status: HTTP_OK, text: PAGE_TEXT});
        expect(logged).toEqual([]);
    });

    test("a request whose host cannot be read is refused", async () => {
        for (const host of UNREADABLE_HOSTS) expect((await rawAnswerToHost(host)).includes(` ${HTTP_BAD_REQUEST} `)).toBe(true);
        expect(logged).toEqual([]);
    });

    test("a failure answers one sentence without source or error text, and the server's own log has the error", async () => {
        const {status, text} = await answerTo(FAILING_PATH);
        expect(status).toBe(HTTP_INTERNAL_ERROR);
        expect(text).toBe("The server could not answer this request");
        expect(logged.length).toBe(1);
        expect(errorText(logged[0][1])).toBe(SOURCE_WORD);
    });

    test("a file that disappears while it is asked for answers the same sentence", async () => {
        const missing = Bun.serve({...PLAIN_FAILURE_ANSWERS, port: ANY_FREE_PORT, hostname: LOOPBACK, fetch: () => new Response(Bun.file(join(folder, "gone.js")))});
        const response = await fetch(`http://${LOOPBACK}:${missing.port}/`);
        expect(response.status).toBe(HTTP_INTERNAL_ERROR);
        expect(await response.text()).toBe("The server could not answer this request");
        void missing.stop(CLOSE_CONNECTIONS);
    });
});
