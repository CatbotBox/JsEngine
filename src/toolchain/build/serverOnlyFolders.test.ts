import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {serverOnlyFolderOf} from "../../hosts/server";
import {copyServerOnlyFiles} from "./serverOnlyFolders";

const SCENE = "cave.scene.json";

let folder: string;

describe("what only a game's server gets", () => {
    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-server-only-"));
    });

    afterEach(() => rmSync(folder, {recursive: true, force: true}));

    test("goes along with its script into a desktop app, under the script's new name", () => {
        const built = join(folder, "mine.js"), staged = join(folder, "app", "game-server.js");
        mkdirSync(join(serverOnlyFolderOf(built), "scenes"), {recursive: true});
        writeFileSync(join(serverOnlyFolderOf(built), "scenes", SCENE), "every tile");
        copyServerOnlyFiles(built, staged);
        expect(readFileSync(join(serverOnlyFolderOf(staged), "scenes", SCENE), "utf8")).toBe("every tile");
    });

    test("is nothing for a game without such files", () => {
        const staged = join(folder, "app", "game-server.js");
        copyServerOnlyFiles(join(folder, "other.js"), staged);
        expect(existsSync(serverOnlyFolderOf(staged))).toBe(false);
    });
});
