import {SAVED_COUNT, SAVED_FLAG, savedList, savedMap, savedOr, savedRecord} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";
import {mergedStarsOf, NO_STARS, starCountOf} from "./stageStars";
import type {StageStars} from "./stageStars";

const STAGE_STARS = savedRecord({cleared: SAVED_FLAG, underPar: SAVED_FLAG, fewDeaths: SAVED_FLAG});
const DIFFICULTY_PROGRESS = savedRecord({reachedStages: SAVED_COUNT, stars: savedOr(savedList<StageStars>(STAGE_STARS), () => [])});
export const CAMPAIGN = savedMap(DIFFICULTY_PROGRESS);

export type DifficultyProgress = Readonly<SavedIn<typeof DIFFICULTY_PROGRESS>>;

export type CampaignProgress = SavedIn<typeof CAMPAIGN>;

const FIRST_STAGE_ONLY = 1;
const NO_STAR_COUNT = 0;
const NO_PROGRESS: DifficultyProgress = {reachedStages: FIRST_STAGE_ONLY, stars: []};

export function noCampaignProgress(): CampaignProgress {
    return new Map();
}

export function reachedStagesOn(campaign: CampaignProgress, difficulty: string, stageCount: number): number {
    const reached = campaign.get(difficulty)?.reachedStages ?? FIRST_STAGE_ONLY;
    return Math.max(FIRST_STAGE_ONLY, Math.min(reached, stageCount));
}

export function addReachedStage(campaign: CampaignProgress, difficulty: string, stageNumber: number): boolean {
    const progress = campaign.get(difficulty);
    if (progress !== undefined && progress.reachedStages >= stageNumber) return false;
    campaign.set(difficulty, {...progress ?? NO_PROGRESS, reachedStages: stageNumber});
    return true;
}

export function stageStarsOn(campaign: CampaignProgress, difficulty: string, stage: number): StageStars {
    return campaign.get(difficulty)?.stars[stage] ?? NO_STARS;
}

export function starTotalOn(campaign: CampaignProgress, difficulty: string, stageCount: number): number {
    const stars = campaign.get(difficulty)?.stars ?? NO_PROGRESS.stars;
    return stars.slice(0, stageCount).reduce((total, each) => total + starCountOf(each), NO_STAR_COUNT);
}

export function addStageStars(campaign: CampaignProgress, difficulty: string, stage: number, earned: StageStars): boolean {
    const before = stageStarsOn(campaign, difficulty, stage), best = mergedStarsOf(before, earned);
    if (starCountOf(best) === starCountOf(before)) return false;
    const progress = campaign.get(difficulty) ?? NO_PROGRESS;
    const stars = Array.from({length: Math.max(progress.stars.length, stage + 1)}, (_, index) => index === stage ? best : progress.stars[index] ?? NO_STARS);
    campaign.set(difficulty, {...progress, stars});
    return true;
}
