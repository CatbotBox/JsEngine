import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {SaveData} from "../saveData/saveData";
import {Leaderboards, leaderboardsOf} from "./leaderboards";
import {LEADERBOARD_SYSTEMS} from "./leaderboardSystems";
import {OFFER_URL, ScriptedSite, testLeaderboardSettings} from "./leaderboardTestRig";

const STEP_MS = 20;

function steppedWorld(site: ScriptedSite | undefined): World {
    const world = new World({platform: new MemoryPlatform({site})});
    createSystems(world, LEADERBOARD_SYSTEMS);
    world.step(STEP_MS);
    world.resources.insert(testLeaderboardSettings());
    world.step(STEP_MS);
    world.step(STEP_MS);
    return world;
}

describe("LeaderboardConnectSystem", () => {
    test("asks for the offer once, when the world has its settings", async () => {
        const site = new ScriptedSite(), leaderboards = leaderboardsOf(steppedWorld(site));
        await leaderboards.settled();
        expect([site.lines, leaderboards.offered]).toEqual([[`GET ${OFFER_URL}`], true]);
    });

    test("does nothing in a world without a site", () => {
        const {resources} = steppedWorld(undefined);
        expect([resources.tryGet(Leaderboards), resources.tryGet(SaveData)]).toEqual([undefined, undefined]);
    });
});
