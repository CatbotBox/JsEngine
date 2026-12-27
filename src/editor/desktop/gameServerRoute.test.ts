import {describe, expect, test} from "../../engine/testing/harness";
import {GAME_SERVER_PATH, GAME_SERVER_START_PATH, GAME_SERVER_STOP_PATH} from "../../engine/network/gameServerRoutes";
import {isGameServerRoute, NO_GAME_SERVER, OWN_PAGE_ONLY, PORT_NEEDED, respondToGameServer, SERVER_ID_NEEDED} from "./gameServerRoute";
import type {RoutedGameServer} from "./gameServerRoute";

const PAGE_ORIGIN = "app://bundle";
const REQUEST_TYPE = "application/json";
const PORT = 7790;
const START_BODY = JSON.stringify({port: PORT});

class RecordingServer implements RoutedGameServer {
    public readonly calls: string[] = [];

    public constructor(private readonly failureOrNone?: string) {
    }

    public async start(port: number): Promise<{id: number, port: number, lanAddresses: readonly string[]}> {
        this.calls.push(`start ${port}`);
        if (this.failureOrNone !== undefined) throw new Error(this.failureOrNone);
        return {id: 1, port, lanAddresses: ["10.0.0.5"]};
    }

    public async stopServer(id: number): Promise<void> {
        this.calls.push(`stop ${id}`);
    }
}

async function answered(server: RoutedGameServer | undefined, path: string, init: RequestInit = {}): Promise<readonly [number, string]> {
    const response = await respondToGameServer(new Request(PAGE_ORIGIN + path, init), server);
    return [response.status, await response.text()];
}

function post(body: string, contentType = REQUEST_TYPE): RequestInit {
    return {method: "POST", body, headers: {"content-type": contentType}};
}

describe("the window's game server route", () => {
    test("handles its own three paths and no other", () => {
        expect([GAME_SERVER_PATH, GAME_SERVER_START_PATH, GAME_SERVER_STOP_PATH].every(isGameServerRoute)).toBe(true);
        expect(["/", "/__game-server/", "/__game-server/other", "/tanks/__game-server"].some(isGameServerRoute)).toBe(false);
    });

    test("says whether the window has a game server", async () => {
        expect(await answered(new RecordingServer(), GAME_SERVER_PATH)).toEqual([204, ""]);
        for (const path of [GAME_SERVER_PATH, GAME_SERVER_START_PATH]) expect(await answered(undefined, path)).toEqual([404, NO_GAME_SERVER]);
    });

    test("starts on the asked port and answers with the address, or with the reason it could not", async () => {
        const server = new RecordingServer(), refusing = new RecordingServer("port 7790 is already in use");
        expect(await answered(server, GAME_SERVER_START_PATH, post(START_BODY))).toEqual([200, JSON.stringify({id: 1, port: PORT, lanAddresses: ["10.0.0.5"]})]);
        expect(await answered(refusing, GAME_SERVER_START_PATH, post(START_BODY))).toEqual([500, "port 7790 is already in use"]);
        expect(server.calls).toEqual([`start ${PORT}`]);
    });

    test("stops the server the page names", async () => {
        const server = new RecordingServer();
        expect(await answered(server, GAME_SERVER_STOP_PATH, post(`{"id":4}`))).toEqual([204, ""]);
        expect(await answered(server, GAME_SERVER_STOP_PATH, post("{}"))).toEqual([400, SERVER_ID_NEEDED]);
        expect(server.calls).toEqual(["stop 4"]);
    });

    test("a request in a form another site can send starts and stops nothing", async () => {
        const server = new RecordingServer();
        for (const contentType of ["text/plain;charset=UTF-8", "text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", ""]) {
            expect(await answered(server, GAME_SERVER_START_PATH, post(START_BODY, contentType))).toEqual([403, OWN_PAGE_ONLY]);
            expect(await answered(server, GAME_SERVER_STOP_PATH, post(`{"id":1}`, contentType))).toEqual([403, OWN_PAGE_ONLY]);
        }
        expect(server.calls).toEqual([]);
    });

    test("a wrong method or a port no game may take is refused", async () => {
        const server = new RecordingServer();
        expect((await answered(server, GAME_SERVER_START_PATH))[0]).toBe(405);
        expect((await answered(server, GAME_SERVER_PATH, post("")))[0]).toBe(405);
        for (const body of ["", `{"port":80}`, `{"port":"7790"}`]) expect(await answered(server, GAME_SERVER_START_PATH, post(body))).toEqual([400, PORT_NEEDED]);
        expect(server.calls).toEqual([]);
    });
});
