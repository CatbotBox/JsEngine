import {describe, expect, test} from "../../engine/testing/harness";
import {GAME_SERVER_PATH, GAME_SERVER_START_PATH, GAME_SERVER_STOP_PATH} from "../../engine/network/gameServerRoutes";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {failureOf, nextTask} from "../../engine/testing/promises";
import {pageGameServerLauncher, WEB_PAGE_CANNOT_HOST, WINDOW_CANNOT_HOST} from "./pageLocalGameServer";
import type {GameServerFetch} from "./pageLocalGameServer";

const APP_PAGE = {protocol: "app:"};
const PORT = 7790;
const STARTED = {id: 3, port: PORT, lanAddresses: ["192.168.1.20"]};

interface Answer {
    readonly ok: boolean;
    readonly text: string;
}

class FakeWindow {
    public readonly asked: string[] = [];
    public readonly fetch: GameServerFetch;

    public constructor(answers: Readonly<Record<string, Answer>>) {
        this.fetch = async (url, init) => {
            this.asked.push([init?.method ?? "GET", url, init?.headers["Content-Type"] ?? "", init?.body ?? ""].join(" ").trimEnd());
            const answer = answers[url];
            if (answer === undefined) throw new Error("no answer");
            return {ok: answer.ok, text: async () => answer.text};
        };
    }
}

const AVAILABLE: Answer = {ok: true, text: ""};

describe("pageGameServerLauncher", () => {
    test("a web page can't host, says where to host instead and never asks its server", async () => {
        const window = new FakeWindow({[GAME_SERVER_PATH]: AVAILABLE});
        for (const protocol of ["http:", "https:", "file:"]) {
            const launcher = await pageGameServerLauncher({location: {protocol}, fetch: window.fetch});
            expect([launcher.unavailableReason, await failureOf(launcher.launch(PORT))]).toEqual([WEB_PAGE_CANNOT_HOST, WEB_PAGE_CANNOT_HOST]);
        }
        expect((await pageGameServerLauncher({})).unavailableReason).toBe(WEB_PAGE_CANNOT_HOST);
        expect(window.asked).toEqual([]);
    });

    test("a desktop window without a game server can't host and says so", async () => {
        const refusals: readonly Readonly<Record<string, Answer>>[] = [{[GAME_SERVER_PATH]: {ok: false, text: ""}}, {}];
        for (const answers of refusals) {
            expect((await pageGameServerLauncher({location: APP_PAGE, fetch: new FakeWindow(answers).fetch})).unavailableReason).toBe(WINDOW_CANNOT_HOST);
        }
    });

    test("a desktop window with one starts it on the asked port and stops the very server it started", async () => {
        const window = new FakeWindow({[GAME_SERVER_PATH]: AVAILABLE, [GAME_SERVER_START_PATH]: {ok: true, text: JSON.stringify(STARTED)}, [GAME_SERVER_STOP_PATH]: AVAILABLE});
        const launcher = await pageGameServerLauncher({location: APP_PAGE, fetch: window.fetch});
        expect([launcher.unavailableReason, launcher.lanAddresses()]).toEqual([undefined, []]);
        const running = await launcher.launch(PORT);
        expect([running.port, launcher.lanAddresses()]).toEqual([PORT, STARTED.lanAddresses]);
        running.stop();
        await nextTask();
        expect(window.asked).toEqual([`GET ${GAME_SERVER_PATH}`, `POST ${GAME_SERVER_START_PATH} application/json {"port":${PORT}}`, `POST ${GAME_SERVER_STOP_PATH} application/json {"id":${STARTED.id}}`]);
    });

    test("a refused start fails with the window's own words, and an unreadable answer fails too", async () => {
        const answers: readonly (readonly [Answer, string])[] = [
            [{ok: false, text: "port 7790 is already in use"}, "port 7790 is already in use"],
            [{ok: true, text: "{}"}, "the desktop app sent an answer this page cannot read"],
        ];
        for (const [answer, failure] of answers) {
            const window = new FakeWindow({[GAME_SERVER_PATH]: AVAILABLE, [GAME_SERVER_START_PATH]: answer});
            const launcher = await pageGameServerLauncher({location: APP_PAGE, fetch: window.fetch});
            expect(await failureOf(launcher.launch(PORT))).toBe(failure);
        }
    });

    test("a stop the window doesn't answer is a warning, not a failure", async () => {
        const window = new FakeWindow({[GAME_SERVER_PATH]: AVAILABLE, [GAME_SERVER_START_PATH]: {ok: true, text: JSON.stringify(STARTED)}});
        const running = await (await pageGameServerLauncher({location: APP_PAGE, fetch: window.fetch})).launch(PORT);
        const {warnings} = await capturedConsole(async () => {
            running.stop();
            await nextTask();
        });
        expect(warnings).toEqual(["The game server could not be stopped: no answer"]);
    });
});
