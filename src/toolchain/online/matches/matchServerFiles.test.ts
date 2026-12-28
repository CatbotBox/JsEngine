import {mkdirSync, mkdtempSync, rmSync, unlinkSync, utimesSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../../engine/testing/harness";
import {gameServerScriptIn, matchServersOf} from "../../build/gameServerScripts";
import {writeBuiltFile, writeBuiltGameWithoutBoards} from "../../testing/builtGame";
import {MatchServers} from "./matchServerFiles";

const GAME = "tanks";
const SCENE = "scenes/arena.scene.json";
const BUNDLE = "tanks-gpu.worker.js";
const VERSION = /^[0-9a-f]{16}$/;
const EARLIER = new Date("2026-01-01T00:00:00Z");
const LATER = new Date("2026-02-01T00:00:00Z");

let folder: string;
let site: string;
let servers: MatchServers;

function writeScript(text: string, game = GAME): void {
    const place = matchServersOf(site);
    mkdirSync(place.scriptsFolder, {recursive: true});
    writeFileSync(gameServerScriptIn(place, game), text);
}

function currentVersion(): string {
    return servers.filesOf(GAME)!.version;
}

function freshVersion(): string {
    return new MatchServers(site).filesOf(GAME)!.version;
}

describe("the server files of a game's matches", () => {
    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-match-server-files-"));
        site = join(folder, "site");
        writeBuiltGameWithoutBoards(site, GAME);
        writeBuiltFile(site, GAME, SCENE, "the arena");
        writeBuiltFile(site, GAME, BUNDLE, "the page's worker");
        writeScript("the server");
        servers = new MatchServers(site);
    });

    afterEach(() => rmSync(folder, {recursive: true, force: true}));

    test("are its script, the folder the site serves and a version", () => {
        const files = servers.filesOf(GAME)!;
        expect([files.script, files.dataDirectory]).toEqual([gameServerScriptIn(matchServersOf(site), GAME), join(site, GAME)]);
        expect(VERSION.test(files.version)).toBe(true);
    });

    test("are there for every game that has a script and a built folder", () => {
        writeBuiltGameWithoutBoards(site, "marble");
        writeBuiltGameWithoutBoards(site, "swarm");
        writeScript("another server", "swarm");
        writeScript("a server without its game", "chess");
        expect([servers.games(), new MatchServers(join(folder, "missing")).games()]).toEqual([["swarm", GAME], []]);
    });

    test("are none for a game without a script or without a built folder, and for names of no game", () => {
        writeBuiltGameWithoutBoards(site, "marble");
        writeScript("a server without its game", "swarm");
        for (const game of ["marble", "swarm", "missing", "", "..", "../site/tanks", "Tanks", "tanks/"]) expect([game, servers.filesOf(game)]).toEqual([game, undefined]);
        unlinkSync(gameServerScriptIn(matchServersOf(site), GAME));
        expect(servers.filesOf(GAME)).toBe(undefined);
    });

    test("have a new version after a change to the script, the data or the page's bundle", () => {
        const versions = [currentVersion()];
        writeScript("the changed server");
        versions.push(currentVersion());
        writeBuiltFile(site, GAME, SCENE, "the changed arena");
        versions.push(currentVersion());
        writeBuiltFile(site, GAME, BUNDLE, "the page's changed worker");
        versions.push(currentVersion());
        writeBuiltFile(site, GAME, "scenes/second.scene.json", "another arena");
        versions.push(currentVersion());
        expect(new Set(versions).size).toBe(versions.length);
        expect(freshVersion()).toBe(currentVersion());
    });

    test("tell a renamed file and moved text apart", () => {
        writeBuiltFile(site, GAME, "a.json", "one");
        writeBuiltFile(site, GAME, "b.json", "two");
        const before = currentVersion();
        writeBuiltFile(site, GAME, "a.json", "two");
        writeBuiltFile(site, GAME, "b.json", "one");
        expect(freshVersion() === before).toBe(false);
    });

    test("keep their version when only times change, also those written into the list of assets", () => {
        writeBuiltFile(site, GAME, "jsengine.assets.json", JSON.stringify({files: [{path: SCENE, mtimeMs: 1}]}));
        const before = currentVersion();
        writeBuiltFile(site, GAME, "jsengine.assets.json", JSON.stringify({files: [{path: SCENE, mtimeMs: 2}]}));
        for (const path of [SCENE, BUNDLE]) utimesSync(join(site, GAME, path), LATER, LATER);
        expect([currentVersion(), freshVersion()]).toEqual([before, before]);
    });

    test("are read again only when a time or a size changed", () => {
        const path = join(site, GAME, SCENE);
        utimesSync(path, EARLIER, EARLIER);
        const before = currentVersion();
        writeFileSync(path, "THE ARENA");
        utimesSync(path, EARLIER, EARLIER);
        expect([currentVersion() === before, freshVersion() === before]).toEqual([true, false]);
        utimesSync(path, LATER, LATER);
        expect(currentVersion()).toBe(freshVersion());
    });
});
