import {describe, expect, test} from "@jsengine/engine/testing";
import {addReachedStage, addStageStars, CAMPAIGN, noCampaignProgress, reachedStagesOn, stageStarsOn, starTotalOn} from "./campaignProgress";
import {NO_STARS} from "./stageStars";

const NORMAL = "NORMAL";
const HARD = "HARD";
const STAGES = 8;
const QUICK = {cleared: true, underPar: true, fewDeaths: false};
const CAREFUL = {cleared: true, underPar: false, fewDeaths: true};
const ALL_STARS = {cleared: true, underPar: true, fewDeaths: true};

describe("campaign progress", () => {
    test("starts at stage 1 on every difficulty", () => {
        expect(reachedStagesOn(noCampaignProgress(), NORMAL, STAGES)).toBe(1);
    });

    test("keeps the furthest stage of each difficulty", () => {
        const campaign = noCampaignProgress();
        expect([addReachedStage(campaign, NORMAL, 3), addReachedStage(campaign, NORMAL, 2), addReachedStage(campaign, NORMAL, 3), addReachedStage(campaign, HARD, 1)]).toEqual([true, false, false, true]);
        expect([reachedStagesOn(campaign, NORMAL, STAGES), reachedStagesOn(campaign, HARD, STAGES)]).toEqual([3, 1]);
    });

    test("clamps saved stages to the stages there are", () => {
        const campaign = CAMPAIGN.read({[NORMAL]: {reachedStages: 99}, [HARD]: {reachedStages: 0}}, "campaign");
        expect([reachedStagesOn(campaign, NORMAL, STAGES), reachedStagesOn(campaign, HARD, STAGES)]).toEqual([STAGES, 1]);
    });

    test("collects each star over several clears, per stage and difficulty", () => {
        const campaign = noCampaignProgress();
        expect([addStageStars(campaign, NORMAL, 2, QUICK), addStageStars(campaign, NORMAL, 2, QUICK), addStageStars(campaign, NORMAL, 2, CAREFUL)]).toEqual([true, false, true]);
        expect([stageStarsOn(campaign, NORMAL, 2), stageStarsOn(campaign, NORMAL, 0), stageStarsOn(campaign, HARD, 2)]).toEqual([ALL_STARS, NO_STARS, NO_STARS]);
        expect([starTotalOn(campaign, NORMAL, STAGES), starTotalOn(campaign, NORMAL, 2), starTotalOn(campaign, HARD, STAGES)]).toEqual([3, 0, 0]);
    });

    test("keeps the stars when a further stage begins and reads a save without any", () => {
        const campaign = CAMPAIGN.read({[NORMAL]: {reachedStages: 2}}, "campaign");
        addStageStars(campaign, NORMAL, 0, QUICK);
        addReachedStage(campaign, NORMAL, 3);
        expect([reachedStagesOn(campaign, NORMAL, STAGES), starTotalOn(campaign, NORMAL, STAGES)]).toEqual([3, 2]);
    });
});
