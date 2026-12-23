import {expect, test} from "../../engine/testing/harness";
import {projectFilePreload} from "./projectFilePreload";
import {FakeSite} from "./testing/servedFiles";

const MANIFEST_URL = "demo/swarm/jsengine.project.json";
const INPUT_URL = "demo/swarm/assets/input.asset.json";
const LAZY_URL = "demo/swarm/assets/level.asset.json";

test("a project's files are fetched below its folder once each, lazily listed ones when it reads them, and one the site does not serve stays missing", async () => {
    const site = new FakeSite({[MANIFEST_URL]: "manifest", [LAZY_URL]: "level"}), files = site.fileSource(), preload = projectFilePreload(files, "demo/swarm");
    await files.preload([{path: LAZY_URL, size: "level".length, lazy: true}]);
    await preload(["jsengine.project.json"]);
    await preload(["jsengine.project.json", "assets/input.asset.json", "assets/level.asset.json"]);
    expect(site.requested).toEqual([MANIFEST_URL, INPUT_URL, LAZY_URL]);
    expect([files.readText(MANIFEST_URL), files.exists(INPUT_URL), files.readText(LAZY_URL)]).toEqual(["manifest", false, "level"]);
});
