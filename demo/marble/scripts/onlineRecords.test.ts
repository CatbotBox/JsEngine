import {describe, expect, test} from "@jsengine/engine/testing";
import config from "../assets/config.asset.json";
import leaderboards from "../assets/leaderboards.asset.json";
import {MarbleConfig} from "../generated/resources";
import {marathonSets} from "./marathonCourses";
import {levelBoard, marathonBoard} from "./onlineRecords";

const {levels, levelSets} = config.fields;

function boardsOf(groupId: string): readonly string[] {
    return leaderboards.fields.groups.find(({id}) => id === groupId)?.boards ?? [];
}

describe("the online records", () => {
    test("have a board for every level and for no other", () => {
        const keys = levels.map(levelBoard);
        expect(keys.map(({board}) => board)).toEqual(boardsOf("level"));
        expect(new Set(keys.map(({group}) => group))).toEqual(new Set(["level"]));
    });

    test("have a board for every marathon and for no other", () => {
        const keys = marathonSets(Object.assign(new MarbleConfig(), {levels, levelSets})).map(marathonBoard);
        expect(keys.map(({board}) => board)).toEqual(boardsOf("marathon"));
        expect(boardsOf("marathon")).toEqual(["world-1", "world-2", "world-3", "world-4", "full"]);
        expect(new Set(keys.map(({group}) => group))).toEqual(new Set(["marathon"]));
    });
});
