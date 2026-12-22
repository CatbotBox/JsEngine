import {describe, expect, test} from "@jsengine/engine/testing";
import {addReachedStage, campaignProgressData, campaignProgressOf, noCampaignProgress, reachedStagesOn} from "./campaignProgress";

const NORMAL = "NORMAL";
const HARD = "HARD";
const STAGES = 8;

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
        const campaign = campaignProgressOf({[NORMAL]: {reachedStages: 99}, [HARD]: {reachedStages: 0}})!;
        expect([reachedStagesOn(campaign, NORMAL, STAGES), reachedStagesOn(campaign, HARD, STAGES)]).toEqual([STAGES, 1]);
    });

    test("reads back what it writes", () => {
        const campaign = noCampaignProgress();
        addReachedStage(campaign, NORMAL, 4);
        expect(campaignProgressOf(JSON.parse(JSON.stringify(campaignProgressData(campaign))))).toEqual(campaign);
    });

    test("refuses damaged data", () => {
        const damaged: readonly unknown[] = [undefined, null, 3, [], {[NORMAL]: 3}, {[NORMAL]: {}}, {[NORMAL]: {reachedStages: "3"}}, {[NORMAL]: {reachedStages: 2.5}}, {[NORMAL]: {reachedStages: -1}}];
        expect(damaged.map(campaignProgressOf)).toEqual(damaged.map(() => undefined));
    });
});
