import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {LaunchParameters} from "../../engine/project/launchParameters";
import {installLaunchParameters} from "./pageLaunchParameters";
import {FakeScope, INIT, NO_QUERY, openConnection} from "./worldWorkerTestFixtures";

const EDITED_PROJECT = "demo/widgets";
const PROJECT_PARAMETER = "project";

describe("installLaunchParameters", () => {
    test("inserts the page's query as the world's LaunchParameters", async () => {
        const page = await openConnection(new FakeScope(), undefined, {...INIT, query: `?${PROJECT_PARAMETER}=${encodeURIComponent(EDITED_PROJECT)}`});
        const world = new World({platform: new MemoryPlatform()});
        const installed = installLaunchParameters(world, page);
        expect(world.resources.tryGet(LaunchParameters)).toBe(installed);
        expect(installed.get(PROJECT_PARAMETER)).toBe(EDITED_PROJECT);
    });

    test("a page that sent no query gives the world empty LaunchParameters", async () => {
        const world = new World({platform: new MemoryPlatform()});
        expect(installLaunchParameters(world, await openConnection()).get(PROJECT_PARAMETER)).toBe(undefined);
        expect(installLaunchParameters(new World({platform: new MemoryPlatform()}), {query: NO_QUERY}).get(PROJECT_PARAMETER)).toBe(undefined);
    });
});
