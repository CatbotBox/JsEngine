import {mergedStarsOf, NO_STARS, starCountOf} from "./stageStars";
import type {StageStars} from "./stageStars";

export interface DifficultyProgress {
    readonly reachedStages: number;
    readonly stars: readonly StageStars[];
}

export type CampaignProgress = Map<string, DifficultyProgress>;

export type CampaignProgressData = Readonly<Record<string, DifficultyProgress>>;

const FIRST_STAGE_ONLY = 1;
const NO_STAGES = 0;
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

export function campaignProgressData(campaign: CampaignProgress): CampaignProgressData {
    return Object.fromEntries(campaign);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stageStarsOf(value: unknown): StageStars | undefined {
    if (!isRecord(value)) return undefined;
    const {cleared, underPar, fewDeaths} = value;
    if (typeof cleared !== "boolean" || typeof underPar !== "boolean" || typeof fewDeaths !== "boolean") return undefined;
    return {cleared, underPar, fewDeaths};
}

function starListOf(value: unknown): StageStars[] | undefined {
    if (value === undefined) return [];
    if (!Array.isArray(value)) return undefined;
    const stars = value.map(stageStarsOf).filter(each => each !== undefined);
    return stars.length === value.length ? stars : undefined;
}

function difficultyProgressOf(value: unknown): DifficultyProgress | undefined {
    if (!isRecord(value)) return undefined;
    const reachedStages = value.reachedStages, stars = starListOf(value.stars);
    if (stars === undefined || typeof reachedStages !== "number" || !Number.isInteger(reachedStages) || reachedStages < NO_STAGES) return undefined;
    return {reachedStages, stars};
}

export function campaignProgressOf(data: unknown): CampaignProgress | undefined {
    if (!isRecord(data)) return undefined;
    const campaign = noCampaignProgress();
    for (const [difficulty, value] of Object.entries(data)) {
        const progress = difficultyProgressOf(value);
        if (progress === undefined) return undefined;
        campaign.set(difficulty, progress);
    }
    return campaign;
}
