import {describe, expect, test} from "@jsengine/engine/testing";
import {StageConfig, StarsText} from "../../generated/resources";
import {clearedStageStarsOf, mergedStarsOf, NO_STARS, stageStarsTextOf, starCountOf} from "./stageStars";

const STAGE = Object.assign(new StageConfig(), {parSeconds: 45, starDeaths: 2});
const TEXT = Object.assign(new StarsText(), {earned: "*", missed: "-"});

describe("stage stars", () => {
    test("a slow clear with many deaths earns only the first star", () => {
        expect(clearedStageStarsOf(STAGE, 60_000, 5)).toEqual({cleared: true, underPar: false, fewDeaths: false});
    });

    test("the time star needs a time under par", () => {
        expect([44_999, 45_000].map(timeMs => clearedStageStarsOf(STAGE, timeMs, 5).underPar)).toEqual([true, false]);
    });

    test("the lives star allows the stage's number of deaths", () => {
        expect([0, 2, 3].map(deaths => clearedStageStarsOf(STAGE, 60_000, deaths).fewDeaths)).toEqual([true, true, false]);
    });

    test("merging keeps every star either clear earned", () => {
        const merged = mergedStarsOf(clearedStageStarsOf(STAGE, 1, 5), clearedStageStarsOf(STAGE, 60_000, 0));
        expect([starCountOf(merged), starCountOf(mergedStarsOf(NO_STARS, NO_STARS))]).toEqual([3, 0]);
    });

    test("shows the stars in a fixed order", () => {
        expect(stageStarsTextOf(TEXT, {cleared: true, underPar: false, fewDeaths: true})).toBe("* - *");
    });
});
