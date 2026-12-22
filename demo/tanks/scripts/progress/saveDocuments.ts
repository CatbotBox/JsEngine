import type {SaveDocument} from "@jsengine/engine/saveData";
import {campaignProgressData, campaignProgressOf, noCampaignProgress} from "./campaignProgress";
import type {CampaignProgress} from "./campaignProgress";
import {lifetimeStatsData, lifetimeStatsOf, noLifetimeStats} from "./lifetimeStats";
import type {LifetimeStats} from "./lifetimeStats";
import {emptyHighScoreTables, highScoreTablesData, highScoreTablesOf} from "./highScores";
import type {HighScoreTables} from "./highScores";

export interface TanksUnlocks {
    readonly difficulties: Set<string>;
}

export interface SavedRunOptions {
    readonly difficulty: string;
    readonly run: string;
}

export interface SavedTips {
    readonly seen: boolean;
}

export type SavedSettings = Map<string, unknown>;

export interface SavedJoinAddresses {
    readonly last: string;
    readonly recent: readonly string[];
}

const FIRST_VERSION = 1;
const NO_RUN = "";
export const NO_SAVED_DIFFICULTY = "";
const NO_RUN_OPTIONS: SavedRunOptions = {difficulty: NO_SAVED_DIFFICULTY, run: NO_RUN};
const NO_TIPS_SEEN: SavedTips = {seen: false};
const NO_JOIN_ADDRESSES: SavedJoinAddresses = {last: "", recent: []};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTextList(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}

function inFirstVersion<T>(read: (data: unknown) => T | undefined): (data: unknown, storedVersion: number) => T | undefined {
    return (data, storedVersion) => storedVersion === FIRST_VERSION ? read(data) : undefined;
}

export function noUnlocks(): TanksUnlocks {
    return {difficulties: new Set()};
}

function unlocksOf(data: unknown): TanksUnlocks | undefined {
    if (!isRecord(data) || !isTextList(data.difficulties)) return undefined;
    return {difficulties: new Set(data.difficulties)};
}

function runOptionsOf(data: unknown): SavedRunOptions | undefined {
    if (!isRecord(data) || typeof data.difficulty !== "string") return undefined;
    return {difficulty: data.difficulty, run: typeof data.run === "string" ? data.run : NO_RUN};
}

function tipsOf(data: unknown): SavedTips | undefined {
    if (!isRecord(data) || typeof data.seen !== "boolean") return undefined;
    return {seen: data.seen};
}

function seenBotStylesOf(data: unknown): Set<string> | undefined {
    return isRecord(data) && isTextList(data.styles) ? new Set(data.styles) : undefined;
}

function settingsOf(data: unknown): SavedSettings | undefined {
    return isRecord(data) ? new Map(Object.entries(data)) : undefined;
}

function joinAddressesOf(data: unknown): SavedJoinAddresses | undefined {
    if (!isRecord(data) || typeof data.last !== "string" || !isTextList(data.recent)) return undefined;
    return {last: data.last, recent: data.recent};
}

export const UNLOCKS_DOCUMENT: SaveDocument<TanksUnlocks> = {
    key: "unlocks",
    version: FIRST_VERSION,
    fallback: noUnlocks,
    read: inFirstVersion(unlocksOf),
    write: unlocks => ({difficulties: [...unlocks.difficulties]}),
};

export const CAMPAIGN_DOCUMENT: SaveDocument<CampaignProgress> = {
    key: "campaign",
    version: FIRST_VERSION,
    fallback: noCampaignProgress,
    read: inFirstVersion(campaignProgressOf),
    write: campaignProgressData,
};

export const HIGH_SCORES_DOCUMENT: SaveDocument<HighScoreTables> = {
    key: "highScores",
    version: FIRST_VERSION,
    fallback: emptyHighScoreTables,
    read: inFirstVersion(highScoreTablesOf),
    write: highScoreTablesData,
};

export const COOP_HIGH_SCORES_DOCUMENT: SaveDocument<HighScoreTables> = {
    key: "coopHighScores",
    version: FIRST_VERSION,
    fallback: emptyHighScoreTables,
    read: inFirstVersion(highScoreTablesOf),
    write: highScoreTablesData,
};

export const SURVIVAL_HIGH_SCORES_DOCUMENT: SaveDocument<HighScoreTables> = {
    key: "survivalHighScores",
    version: FIRST_VERSION,
    fallback: emptyHighScoreTables,
    read: inFirstVersion(highScoreTablesOf),
    write: highScoreTablesData,
};

export const COOP_SURVIVAL_HIGH_SCORES_DOCUMENT: SaveDocument<HighScoreTables> = {
    key: "coopSurvivalHighScores",
    version: FIRST_VERSION,
    fallback: emptyHighScoreTables,
    read: inFirstVersion(highScoreTablesOf),
    write: highScoreTablesData,
};

export const RUN_OPTIONS_DOCUMENT: SaveDocument<SavedRunOptions> = {
    key: "runOptions",
    version: FIRST_VERSION,
    fallback: () => NO_RUN_OPTIONS,
    read: inFirstVersion(runOptionsOf),
};

export const TIPS_DOCUMENT: SaveDocument<SavedTips> = {
    key: "tips",
    version: FIRST_VERSION,
    fallback: () => NO_TIPS_SEEN,
    read: inFirstVersion(tipsOf),
};

export const SEEN_BOT_STYLES_DOCUMENT: SaveDocument<Set<string>> = {
    key: "seenBotStyles",
    version: FIRST_VERSION,
    fallback: () => new Set(),
    read: inFirstVersion(seenBotStylesOf),
    write: styles => ({styles: [...styles]}),
};

export const STATS_DOCUMENT: SaveDocument<LifetimeStats> = {
    key: "stats",
    version: FIRST_VERSION,
    fallback: noLifetimeStats,
    read: inFirstVersion(lifetimeStatsOf),
    write: lifetimeStatsData,
};

export const SETTINGS_DOCUMENT: SaveDocument<SavedSettings> = {
    key: "settings",
    version: FIRST_VERSION,
    fallback: () => new Map(),
    read: inFirstVersion(settingsOf),
    write: settings => Object.fromEntries(settings),
};

export const JOIN_ADDRESSES_DOCUMENT: SaveDocument<SavedJoinAddresses> = {
    key: "joinAddresses",
    version: FIRST_VERSION,
    fallback: () => NO_JOIN_ADDRESSES,
    read: inFirstVersion(joinAddressesOf),
    write: addresses => ({last: addresses.last, recent: [...addresses.recent]}),
};
