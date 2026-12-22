export interface DifficultyProgress {
    readonly reachedStages: number;
}

export type CampaignProgress = Map<string, DifficultyProgress>;

export type CampaignProgressData = Readonly<Record<string, DifficultyProgress>>;

const FIRST_STAGE_ONLY = 1;
const NO_STAGES = 0;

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
    campaign.set(difficulty, {...progress, reachedStages: stageNumber});
    return true;
}

export function campaignProgressData(campaign: CampaignProgress): CampaignProgressData {
    return Object.fromEntries(campaign);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function difficultyProgressOf(value: unknown): DifficultyProgress | undefined {
    if (!isRecord(value)) return undefined;
    const reachedStages = value.reachedStages;
    if (typeof reachedStages !== "number" || !Number.isInteger(reachedStages) || reachedStages < NO_STAGES) return undefined;
    return {reachedStages};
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
