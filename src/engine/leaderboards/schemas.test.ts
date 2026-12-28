import {describe, expect, test} from "../testing/harness";
import {World} from "../core/world";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {dataAssetsOf, serializeDataAsset} from "../scene/dataAssets";
import {registerSchemaEntries} from "../scene/schemaEntries";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {dataAssetText} from "../testing/sceneDocuments";
import {LeaderboardBest, LeaderboardGroup, LeaderboardPlayers, LeaderboardSettings} from "./leaderboardSettings";
import {testLeaderboardSettings} from "./leaderboardTestRig";
import {LEADERBOARD_SETTINGS_SCHEMA_ENTRY, LEADERBOARD_SETTINGS_TYPE_NAME} from "./schemas";

const SETTINGS_PATH = "leaderboards.asset.json";

function registry(): ComponentSchemaRegistry {
    const schemas = new ComponentSchemaRegistry();
    registerSchemaEntries(schemas, [LEADERBOARD_SETTINGS_SCHEMA_ENTRY]);
    return schemas;
}

function loaded(text: string): LeaderboardSettings {
    const world = new World({platform: new MemoryPlatform({files: {[SETTINGS_PATH]: text}})});
    return dataAssetsOf(world, registry()).load(SETTINGS_PATH, LeaderboardSettings);
}

describe("the LeaderboardSettings data asset", () => {
    test("reads back what was written", () => {
        const settings = Object.assign(testLeaderboardSettings(), {online: "WORLD"});
        expect({...loaded(serializeDataAsset(registry(), settings))}).toEqual({...settings});
    });

    test("fields left out keep their defaults", () => {
        const {groups: [group], place} = loaded(dataAssetText(LEADERBOARD_SETTINGS_TYPE_NAME, {groups: [{id: "waves", boards: ["endless"]}]}));
        expect([{...group}, place]).toEqual([{id: "waves", players: LeaderboardPlayers.One, best: LeaderboardBest.Highest, min: 0, max: 0, details: [], boards: ["endless"]}, new LeaderboardSettings().place]);
        expect(group).toBeInstanceOf(LeaderboardGroup);
    });
});
