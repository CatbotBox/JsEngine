import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {REPO_ROOT, WEB_DIST, WEB_PROD_DIST, WINDOW_DIST} from "../repoPaths";
import {builtSiteResponder} from "../serve/builtSiteResponder";
import {builtGameServerOf} from "./gameServerBuild";
import {gameServerScriptIn, matchServersOf, WINDOW_GAME_SERVERS} from "./gameServerScripts";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const GAME = "tanks";
const GAME_FOLDER = join(REPO_ROOT, "demo", GAME);
const SITE_ADDRESS = "https://games.example/";

let folder: string;

describe("the folder of built game servers", () => {
    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-game-servers-"));
    });

    afterEach(() => rmSync(folder, {recursive: true, force: true}));

    test("is the window's own for a window, with the data of the dev site", () => {
        expect(gameServerScriptIn(WINDOW_GAME_SERVERS, GAME)).toBe(join(WINDOW_DIST, "game-servers", "tanks.js"));
        expect(WINDOW_GAME_SERVERS.siteFolder).toBe(WEB_DIST);
    });

    test("lies beside a site's folder, one for each site", () => {
        const folders = [WEB_DIST, WEB_PROD_DIST].map(site => matchServersOf(site).scriptsFolder);
        expect(folders.map(dirname)).toEqual([dirname(WEB_DIST), dirname(WEB_PROD_DIST)]);
        expect(new Set([...folders, WEB_DIST, WEB_PROD_DIST, WINDOW_DIST]).size).toBe(5);
        expect(matchServersOf(`${WEB_PROD_DIST}/`).scriptsFolder).toBe(folders[1]);
    });

    test("gives a site's server the data that the site serves", () => {
        const site = join(folder, "site"), place = matchServersOf(site), script = gameServerScriptIn(place, GAME);
        for (const needed of [join(site, GAME), place.scriptsFolder]) mkdirSync(needed, {recursive: true});
        expect(() => builtGameServerOf(GAME_FOLDER, place)).toThrow("does not exist");
        writeFileSync(script, "the server");
        expect(builtGameServerOf(GAME_FOLDER, place)).toEqual({script, dataDirectory: join(site, GAME)});
    });

    test("can't be asked for over the site", async () => {
        const site = join(folder, "site"), {scriptsFolder} = matchServersOf(site), respond = builtSiteResponder(site, {});
        for (const [place, file] of [[site, "index.html"], [scriptsFolder, "tanks.js"]]) {
            mkdirSync(place, {recursive: true});
            writeFileSync(join(place, file), file);
        }
        const statusOf = async (path: string): Promise<number> => (await respond(new Request(SITE_ADDRESS + path))).status;
        expect(await statusOf("")).toBe(HTTP_OK);
        for (const path of ["site-match-servers/tanks.js", "../site-match-servers/tanks.js", "..%2fsite-match-servers%2ftanks.js", "-match-servers/tanks.js", "%2e%2e/site-match-servers/tanks.js", "..%5csite-match-servers%5ctanks.js"]) {
            expect([path, await statusOf(path)]).toEqual([path, HTTP_NOT_FOUND]);
        }
    });
});
