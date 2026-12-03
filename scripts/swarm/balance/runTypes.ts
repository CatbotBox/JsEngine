export const RunOutcome = {
    Died: "died",
    Capped: "capped",
    TimedOut: "timedOut",
    Failed: "failed",
} as const;

export type RunOutcome = typeof RunOutcome[keyof typeof RunOutcome];

export const BossOutcome = {
    Killed: "killed",
    Died: "died",
    Unfinished: "unfinished",
} as const;

export type BossOutcome = typeof BossOutcome[keyof typeof BossOutcome];

export const AugmentPolicyKind = {
    Random: "random",
    Greedy: "greedy",
    Always: "always",
    Skip: "skip",
} as const;

export type AugmentPolicyKind = typeof AugmentPolicyKind[keyof typeof AugmentPolicyKind];

export interface AugmentPolicy {
    readonly kind: AugmentPolicyKind;
    readonly augment: string;
}

export interface RunSettings {
    readonly seed: number;
    readonly ship: number;
    readonly difficulty: number;
    readonly policy: AugmentPolicy;
    readonly skillLevel: number;
    readonly reactionMs: number;
    readonly aimErrorDegrees: number;
    readonly maxWave: number;
    readonly arenaColumns: number;
    readonly arenaRows: number;
    readonly maxMinutes: number;
    readonly overrides: readonly (readonly [string, number])[];
}

export interface BossFight {
    readonly boss: string;
    readonly wave: number;
    readonly outcome: BossOutcome;
    readonly seconds: number;
    readonly livesLost: number;
}

export interface AugmentOffer {
    readonly wave: number;
    readonly offered: readonly string[];
    readonly picked: string | null;
    readonly rerolls: number;
}

export interface ShipHit {
    readonly wave: number;
    readonly cause: string;
    readonly seconds: number;
}

export interface RunResult {
    readonly label: string;
    readonly seed: number;
    readonly outcome: RunOutcome;
    readonly waveReached: number;
    readonly deathCause: string | null;
    readonly seconds: number;
    readonly score: number;
    readonly kills: number;
    readonly augments: Readonly<Record<string, number>>;
    readonly offers: readonly AugmentOffer[];
    readonly hits: readonly ShipHit[];
    readonly bosses: readonly BossFight[];
    readonly error: string | null;
}

export interface RunJob {
    readonly label: string;
    readonly settings: RunSettings;
}
