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
        expect(await redirectedFrom(`${SITE}//tanks`)).toBe(`${SITE}//tanks/`);
        expect(await redirectedFrom(`${SITE}//tanks/?match=K7QF3M`)).toBe(`${SITE}/tanks/?match=K7QF3M`);
        for (const path of ["//elsewhere.example/..%2ftanks", "/javascript:x%2f..%2ftanks"]) expect(await redirectedFrom(SITE + path)).toBeUndefined();
    });

    test("any other spelling of an address leads to the proper one", async () => {
        writeFileSync(join(folder, "tanks", "a b+c.png"), "a picture");
        for (const path of ["/%74anks/", "//tanks/", "/tanks//", "///tanks///"]) expect([path, await redirectedFrom(SITE + path)]).toEqual([path, `${SITE}/tanks/`]);
        expect(await redirectedFrom(`${SITE}/tanks/a%20b+%63.png?v=1`)).toBe(`${SITE}/tanks/a%20b%2Bc.png?v=1`);
        for (const path of ["/tanks/a%20b+c.png", "/tanks/a%20b%2Bc.png", "/tanks/a%20b%2bc.png"]) {
            const response = await builtSiteResponder(folder, {})(new Request(SITE + path));
            expect([path, await response.text()]).toEqual([path, "a picture"]);
        }
    });

    test("a path that hides where it leads finds nothing", async () => {
        for (const path of ["/tanks%2findex.html", "/x%2f../tanks/", "/x/..%5ctanks/", "/x%2F%2e%2e/tanks/", "/tanks/index.html%00"]) {
            const {status} = await builtSiteResponder(folder, {})(new Request(SITE + path));
            expect([path, status]).toEqual([path, HTTP_NOT_FOUND]);
        }
    });

    test("only one folder is served when only that one is asked for", async () => {
        mkdirSync(join(folder, "marble"));
        writeFileSync(join(folder, "marble", "index.html"), "another game");
        const respond = builtSiteResponder(folder, {}, {onlyFolder: "tanks/"}), at = async (path: string) => await respond(new Request(SITE + path));
        expect(await (await at("/tanks/")).text()).toBe("the game page");
        expect((await at("/")).headers.get("Location")).toBe("./tanks/");
        expect((await at("/tanks")).headers.get("Location")).toBe("./tanks/");
        for (const path of ["/marble/", "/marble", "//marble/", "/%6darble/", "/online/marble/scores", "/tanks-2/"]) expect([path, (await at(path)).status]).toEqual([path, HTTP_NOT_FOUND]);
    });

    test("a file that is gone when it is answered is not found", async () => {
        const response = await builtSiteResponder(folder, {}, {answerFile: async () => undefined})(new Request(`${SITE}/tanks/`));
        expect([response.status, response.headers.get("Cache-Control")]).toEqual([HTTP_NOT_FOUND, null]);
    });
});
