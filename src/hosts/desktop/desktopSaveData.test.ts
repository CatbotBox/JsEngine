import * as fs from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {desktopSaveDataUrl, isDesktopSaveDataListing} from "../../engine/saveData";
import {respondToSaveData} from "./desktopSaveData";

const ORIGIN = "app://bundle";
const TEMP_PREFIX = "jsengine-desktop-save-";
const REMOVE_TREE = {recursive: true, force: true} as const;
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_CONFLICT = 409;

let savesDirectory = "";

function request(path: string, method: string = "GET", body?: string): Request {
    return new Request(ORIGIN + path, {method, body});
}

describe("desktop save data responses", () => {
    beforeEach(() => {
        savesDirectory = fs.mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    });

    afterEach(() => {
        fs.rmSync(savesDirectory, REMOVE_TREE);
    });

    test("PUT writes a document under the game's folder, GET lists it with the folder and DELETE removes it", async () => {
        const put = await respondToSaveData(request(desktopSaveDataUrl("Swarm", "unlocks"), "PUT", "[\"BULWARK\"]"), savesDirectory);
        expect(put.status).toBe(HTTP_NO_CONTENT);
        expect(fs.readFileSync(join(savesDirectory, "Swarm", "unlocks.json"), "utf8")).toBe("[\"BULWARK\"]");
        const listed = await respondToSaveData(request(desktopSaveDataUrl("Swarm")), savesDirectory);
        const listing: unknown = await listed.json();
        expect(listed.status === HTTP_OK && isDesktopSaveDataListing(listing)).toBe(true);
        expect(isDesktopSaveDataListing(listing) && listing.documents.unlocks === "[\"BULWARK\"]" && listing.directory.endsWith("Swarm")).toBe(true);
        const removed = await respondToSaveData(request(desktopSaveDataUrl("Swarm", "unlocks"), "DELETE"), savesDirectory);
        expect(removed.status).toBe(HTTP_NO_CONTENT);
        expect(fs.existsSync(join(savesDirectory, "Swarm", "unlocks.json"))).toBe(false);
    });

    test("a game that never saved lists no documents", async () => {
        const listing: unknown = await (await respondToSaveData(request(desktopSaveDataUrl("Never Saved")), savesDirectory)).json();
        expect(isDesktopSaveDataListing(listing) && Object.keys(listing.documents).length === 0).toBe(true);
    });

    test("unsafe folders and keys are refused before touching the disk, and wrong methods are named", async () => {
        expect((await respondToSaveData(request("/__save/..%2F..%2Fetc/passwd"), savesDirectory)).status).toBe(HTTP_BAD_REQUEST);
        expect((await respondToSaveData(request("/__save/Swarm/bad%20key", "PUT", "x"), savesDirectory)).status).toBe(HTTP_BAD_REQUEST);
        expect((await respondToSaveData(request(desktopSaveDataUrl("Swarm"), "PUT", "x"), savesDirectory)).status).toBe(HTTP_METHOD_NOT_ALLOWED);
        expect((await respondToSaveData(request(desktopSaveDataUrl("Swarm", "unlocks"), "PATCH", "x"), savesDirectory)).status).toBe(HTTP_METHOD_NOT_ALLOWED);
        expect(fs.readdirSync(savesDirectory)).toEqual([]);
    });

    test("POST holds a document unless another running program does", async () => {
        const hold = () => respondToSaveData(request(desktopSaveDataUrl("Swarm", "unlocks"), "POST"), savesDirectory);
        expect((await hold()).status).toBe(HTTP_NO_CONTENT);
        const holder = join(savesDirectory, "Swarm", "unlocks.holder"), mark = JSON.parse(fs.readFileSync(holder, "utf8")) as {pid: number};
        fs.writeFileSync(holder, JSON.stringify({...mark, pid: process.ppid}));
        expect((await hold()).status).toBe(HTTP_CONFLICT);
    });
});
