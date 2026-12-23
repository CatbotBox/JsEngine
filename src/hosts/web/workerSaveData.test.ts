import {describe, expect, test} from "../../engine/testing/harness";
import {failureOf} from "../../engine/testing/promises";
import {desktopSaveDataRouteOf} from "../../engine/saveData";
import {DesktopSaveDataStore} from "./desktopSaveDataStore";
import type {SaveDataFetch, SaveDataRequestInit, SaveDataResponse} from "./desktopSaveDataStore";
import {IndexedDbSaveDataStore} from "./indexedDbSaveDataStore";
import {IndexedDbFake} from "./indexedDbTestFixtures";
import {workerSaveDataStore} from "./workerSaveData";

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;
const SAVE_DIRECTORY = "C:/Users/ace/AppData/Roaming/Swarm/save/Swarm";
const DESKTOP_LOCATION = {protocol: "app:"};
const WEB_LOCATION = {protocol: "https:"};

function response(status: number, body: string): SaveDataResponse {
    return {ok: status < HTTP_NOT_FOUND, status, text: async () => body};
}

class DesktopFake {
    public readonly documents = new Map<string, string>();
    public readonly requests: string[] = [];
    public failing = false;
    public heldElsewhere = false;

    public readonly fetch: SaveDataFetch = async (url: string, init?: SaveDataRequestInit) => {
        const method = init?.method ?? "GET";
        this.requests.push(`${method} ${url}`);
        const route = desktopSaveDataRouteOf(url);
        if (route === undefined) return response(HTTP_NOT_FOUND, "no route");
        if (this.failing) return response(HTTP_SERVER_ERROR, "EACCES: permission denied");
        if (route.key === undefined) return response(HTTP_OK, JSON.stringify({directory: SAVE_DIRECTORY, documents: Object.fromEntries(this.documents)}));
        if (method === "POST") return response(this.heldElsewhere ? HTTP_CONFLICT : HTTP_NO_CONTENT, "");
        if (method === "PUT") this.documents.set(route.key, init?.body ?? "");
        else this.documents.delete(route.key);
        return response(HTTP_NO_CONTENT, "");
    };
}

describe("world worker save data", () => {
    test("pages served by the desktop app save through it; other pages use IndexedDB", () => {
        const desktop = new DesktopFake(), indexedDB = new IndexedDbFake();
        expect(workerSaveDataStore({location: DESKTOP_LOCATION, fetch: desktop.fetch, indexedDB}, "Swarm")).toBeInstanceOf(DesktopSaveDataStore);
        expect(workerSaveDataStore({location: WEB_LOCATION, fetch: desktop.fetch, indexedDB}, "Swarm")).toBeInstanceOf(IndexedDbSaveDataStore);
        expect(workerSaveDataStore({indexedDB}, "Swarm")).toBeInstanceOf(IndexedDbSaveDataStore);
    });

    test("without IndexedDB the store refuses, so SaveData falls back to memory", async () => {
        const store = workerSaveDataStore({location: WEB_LOCATION}, "Swarm");
        expect((await failureOf(store.readAll())).includes("IndexedDB")).toBe(true);
    });

    test("the desktop store lists, writes and removes documents in the game's folder and reports the folder it read", async () => {
        const desktop = new DesktopFake();
        desktop.documents.set("unlocks", "[]");
        const store = new DesktopSaveDataStore(desktop.fetch, "Swarm");
        expect(store.location.includes("Swarm")).toBe(true);
        expect([...(await store.readAll()).entries()]).toEqual([["unlocks", "[]"]]);
        expect(store.location).toBe(SAVE_DIRECTORY);
        await store.write("highScores", "{\"solo\":{}}");
        await store.remove("unlocks");
        expect([...desktop.documents.entries()]).toEqual([["highScores", "{\"solo\":{}}"]]);
        expect(desktop.requests).toEqual(["GET /__save/Swarm/", "PUT /__save/Swarm/highScores", "DELETE /__save/Swarm/unlocks"]);
    });

    test("an error answer from the desktop app rejects with its status and text", async () => {
        const desktop = new DesktopFake();
        desktop.failing = true;
        const refusal = await failureOf(new DesktopSaveDataStore(desktop.fetch, "Swarm").write("unlocks", "[]"));
        expect(refusal.includes(`${HTTP_SERVER_ERROR}`) && refusal.includes("permission denied")).toBe(true);
    });

    test("a document another desktop window holds is refused, and may be held later", async () => {
        const desktop = new DesktopFake(), store = new DesktopSaveDataStore(desktop.fetch, "Swarm");
        desktop.heldElsewhere = true;
        expect(await store.hold("unlocks")).toBe(false);
        desktop.heldElsewhere = false;
        expect(await store.hold("unlocks")).toBe(true);
        desktop.failing = true;
        expect((await failureOf(store.hold("scores"))).includes("permission denied")).toBe(true);
    });
});
