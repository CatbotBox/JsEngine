import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {builtSiteResponder} from "./builtSiteResponder";

const HTTP_FOUND = 302;
const HTTP_NOT_FOUND = 404;
const SITE = "https://games.example";

let folder: string;

async function redirectedFrom(address: string): Promise<string | undefined> {
    const response = await builtSiteResponder(folder, {})(new Request(address)), location = response.headers.get("Location");
    return response.status === HTTP_FOUND && location !== null ? new URL(location, address).href : undefined;
}

describe("a game's folder asked for without its last slash", () => {
    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-built-site-"));
        mkdirSync(join(folder, "tanks"));
        writeFileSync(join(folder, "tanks", "index.html"), "the game page");
    });

    afterEach(() => rmSync(folder, {recursive: true, force: true}));

    test("leads to the folder and keeps the query", async () => {
        expect(await redirectedFrom(`${SITE}/tanks`)).toBe(`${SITE}/tanks/`);
        expect(await redirectedFrom(`${SITE}/tanks?match=K7QF3M`)).toBe(`${SITE}/tanks/?match=K7QF3M`);
    });

    test("stays on the site when the address is written to look like another one", async () => {
        for (const path of ["//elsewhere.example/..%2ftanks", "//tanks", "/javascript:x%2f..%2ftanks"]) {
            const location = await redirectedFrom(SITE + path);
            expect(location).toBe(`${SITE}${path}/`);
        }
    });

    test("a file that is gone when it is answered is not found", async () => {
        const response = await builtSiteResponder(folder, {}, async () => undefined)(new Request(`${SITE}/tanks/`));
        expect([response.status, response.headers.get("Cache-Control")]).toEqual([HTTP_NOT_FOUND, null]);
    });
});
