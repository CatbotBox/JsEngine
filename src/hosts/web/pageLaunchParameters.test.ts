import {expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {LaunchParameters} from "../../engine/project/launchParameters";
import {installLaunchParameters} from "./pageLaunchParameters";

test("the page's query becomes the world's LaunchParameters", () => {
    const world = new World({platform: new MemoryPlatform()});
    installLaunchParameters(world, {query: "?project=demo%2Fwidgets"});
    expect(world.resources.get(LaunchParameters).get("project")).toBe("demo/widgets");
});
