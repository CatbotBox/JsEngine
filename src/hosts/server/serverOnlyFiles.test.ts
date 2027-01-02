import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {serverOnlyFolderOf, ServerOnlyFiles} from "./serverOnlyFiles";

describe("ServerOnlyFiles", () => {
    test("a file of the server's own folder stands in for the one the site serves, and the others stay", () => {
        const folder = serverOnlyFolderOf("servers/mine.js");
        const {files} = new MemoryPlatform({files: {"site/mine/scenes/cave.scene.json": "no tiles", "site/mine/a.json": "a", [`${folder}/scenes/cave.scene.json`]: "every tile", "elsewhere/scenes/cave.scene.json": "other"}});
        const served = new ServerOnlyFiles(files, "site/mine", folder);
        expect(["site/mine/scenes/cave.scene.json", "site/mine/a.json", "elsewhere/scenes/cave.scene.json"].map(path => served.readText(path))).toEqual(["every tile", "a", "other"]);
        expect([served.exists("site/mine/scenes/cave.scene.json"), served.exists("site/mine/missing.json")]).toEqual([true, false]);
    });
});
