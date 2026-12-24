import type {ConfigOverride} from "../../balance/configOverrides";

export const PolicyKind = {
    Accepter: "accepter",
    Novice: "novice",
    Skilled: "skilled",
    Reader: "reader",
    Book: "book",
    Saver: "saver",
    Collector: "collector",
} as const;

export type PolicyKind = typeof PolicyKind[keyof typeof PolicyKind];

export const RunOutcome = {
    Won: "won",
    Bankrupt: "bankrupt",
    TimedOut: "timedOut",
    Failed: "failed",
} as const;

export type RunOutcome = typeof RunOutcome[keyof typeof RunOutcome];

export const FairHabit = {
    Own: "own",
    SameGoods: "sameGoods",
    LowestPrice: "lowestPrice",
    Nothing: "nothing",
} as const;

export type FairHabit = typeof FairHabit[keyof typeof FairHabit];

export interface RunSettings {
    readonly seed: number;
    readonly difficulty: number;
    readonly policy: PolicyKind;
    readonly allowedUpgradesOrNullForAll: readonly string[] | null;
    readonly fairHabit: FairHabit;
    readonly maxDays: number;
    readonly overrides: readonly ConfigOverride[];
}

export interface RunJob {
    readonly label: string;
    readonly settings: RunSettings;
}

export interface UpgradePurchase {
    readonly name: string;
    readonly day: number;
}

export interface VisitCounts {
    readonly customers: number;
    readonly sales: number;
    readonly asks: number;
    readonly walkOuts: number;
    readonly missed: number;
    readonly restocks: number;
    readonly deliveries: number;
    readonly deliveryGold: number;
    readonly askedOnce: number;
}

export interface FormCounts {
    readonly visits: number;
    readonly gold: number;
}

export interface AuctionedLot {
    readonly crowd: string;
    readonly item: string;
    readonly count: number;
    readonly sold: boolean;
    readonly gold: number;
}

export interface RunResult {
    readonly label: string;
    readonly seed: number;
    readonly outcome: RunOutcome;
    readonly days: number;
    readonly minutes: number;
    readonly upgrades: readonly UpgradePurchase[];
    readonly counts: VisitCounts;
    readonly forms: Readonly<Record<string, FormCounts>>;
    readonly goals: readonly string[];
    readonly lots: readonly AuctionedLot[];
    readonly error: string | null;
}
