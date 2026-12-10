import type {ConfigOverride} from "../../balance/configOverrides";

export const PolicyKind = {
    Idle: "idle",
    Novice: "novice",
    Skilled: "skilled",
} as const;

export type PolicyKind = typeof PolicyKind[keyof typeof PolicyKind];

export const StageOutcome = {
    Cleared: "cleared",
    Lost: "lost",
    TimedOut: "timedOut",
} as const;

export type StageOutcome = typeof StageOutcome[keyof typeof StageOutcome];

export const RunScope = {
    Stage: "stage",
    Campaign: "campaign",
    Survival: "survival",
} as const;

export type RunScope = typeof RunScope[keyof typeof RunScope];

export interface RunSettings {
    readonly seed: number;
    readonly difficulty: number;
    readonly firstStage: number;
    readonly scope: RunScope;
    readonly policy: PolicyKind;
    readonly reactionMs: number;
    readonly maxStageMinutes: number;
    readonly overrides: readonly ConfigOverride[];
}

export interface RunJob {
    readonly label: string;
    readonly settings: RunSettings;
}

export interface StageResult {
    readonly stage: number;
    readonly outcome: StageOutcome;
    readonly seconds: number;
    readonly kills: number;
    readonly botKills: number;
    readonly deaths: number;
    readonly spawnDeaths: number;
    readonly shotsFired: number;
    readonly points: number;
    readonly botStuckSeconds: number;
    readonly blockedSpawns: number;
}

export interface RunResult {
    readonly label: string;
    readonly seed: number;
    readonly stages: readonly StageResult[];
    readonly score: number;
    readonly error: string | null;
}
