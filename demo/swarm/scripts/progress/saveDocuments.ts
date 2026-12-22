import type {SaveDocument} from "@jsengine/engine/saveData";
import {emptyHighScoreBook, highScoreBookData, highScoreBookOf} from "./highScores";
import type {HighScoreBook} from "./highScores";
import {lifetimeStatsData, lifetimeStatsOf, noLifetimeStats} from "./lifetimeStats";
import type {LifetimeStats} from "./lifetimeStats";
import {ControlDevice} from "../input/controls/controlCodes";
import {isRecord, isTextList} from "./savedValues";

export interface SwarmUnlocks {
    readonly ships: Set<string>;
    readonly difficulties: Set<string>;
    readonly medals: Set<string>;
}

export interface SavedRunOptions {
    readonly ship: string;
    readonly difficulty: string;
}

export type SavedSetting = number | string | boolean | null;

export interface SavedTips {
    readonly seen: boolean;
}

export interface SavedJoinAddresses {
    readonly last: string;
    readonly recent: readonly string[];
}

export type SavedControls = Readonly<Record<ControlDevice, ReadonlyMap<string, string>>>;

const FIRST_VERSION = 1;
const NO_MEDALS: readonly string[] = [];
const NO_RUN_OPTIONS: SavedRunOptions = {ship: "", difficulty: ""};
const NO_TIPS_SEEN: SavedTips = {seen: false};
const NO_JOIN_ADDRESSES: SavedJoinAddresses = {last: "", recent: []};

function isSavedSetting(value: unknown): value is SavedSetting {
    return value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
}

function inFirstVersion<T>(read: (data: unknown) => T | undefined): (data: unknown, storedVersion: number) => T | undefined {
    return (data, storedVersion) => storedVersion === FIRST_VERSION ? read(data) : undefined;
}

export function noUnlocks(): SwarmUnlocks {
    return {ships: new Set(), difficulties: new Set(), medals: new Set()};
}

function unlocksOf(data: unknown): SwarmUnlocks | undefined {
    if (!isRecord(data)) return undefined;
    const {ships, difficulties, medals = NO_MEDALS} = data;
    if (!isTextList(ships) || !isTextList(difficulties) || !isTextList(medals)) return undefined;
    return {ships: new Set(ships), difficulties: new Set(difficulties), medals: new Set(medals)};
}

function runOptionsOf(data: unknown): SavedRunOptions | undefined {
    if (!isRecord(data) || typeof data.ship !== "string" || typeof data.difficulty !== "string") return undefined;
    return {ship: data.ship, difficulty: data.difficulty};
}

function tipsOf(data: unknown): SavedTips | undefined {
    if (!isRecord(data) || typeof data.seen !== "boolean") return undefined;
    return {seen: data.seen};
}

function joinAddressesOf(data: unknown): SavedJoinAddresses | undefined {
    if (!isRecord(data) || typeof data.last !== "string" || !isTextList(data.recent)) return undefined;
    return {last: data.last, recent: data.recent};
}

function settingsOf(data: unknown): Map<string, SavedSetting> | undefined {
    if (!isRecord(data)) return undefined;
    const settings = new Map<string, SavedSetting>();
    for (const [field, value] of Object.entries(data)) {
        if (!isSavedSetting(value)) return undefined;
        settings.set(field, value);
    }
    return settings;
}

function textEntriesOf(data: unknown): Map<string, string> {
    return new Map(Object.entries(isRecord(data) ? data : {}).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function controlsOf(data: unknown): SavedControls | undefined {
    return isRecord(data) ? {[ControlDevice.Key]: textEntriesOf(data[ControlDevice.Key]), [ControlDevice.Pad]: textEntriesOf(data[ControlDevice.Pad])} : undefined;
}

export const UNLOCKS_DOCUMENT: SaveDocument<SwarmUnlocks> = {
    key: "unlocks",
    version: FIRST_VERSION,
    fallback: noUnlocks,
    read: inFirstVersion(unlocksOf),
    write: unlocks => ({ships: [...unlocks.ships], difficulties: [...unlocks.difficulties], medals: [...unlocks.medals]}),
};

export const HIGH_SCORES_DOCUMENT: SaveDocument<HighScoreBook> = {
    key: "highScores",
    version: FIRST_VERSION,
    fallback: emptyHighScoreBook,
    read: inFirstVersion(highScoreBookOf),
    write: highScoreBookData,
};

export const STATS_DOCUMENT: SaveDocument<LifetimeStats> = {
    key: "stats",
    version: FIRST_VERSION,
    fallback: noLifetimeStats,
    read: inFirstVersion(lifetimeStatsOf),
    write: lifetimeStatsData,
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

export const JOIN_ADDRESSES_DOCUMENT: SaveDocument<SavedJoinAddresses> = {
    key: "joinAddresses",
    version: FIRST_VERSION,
    fallback: () => NO_JOIN_ADDRESSES,
    read: inFirstVersion(joinAddressesOf),
    write: addresses => ({last: addresses.last, recent: [...addresses.recent]}),
};

export const SETTINGS_DOCUMENT: SaveDocument<Map<string, SavedSetting>> = {
    key: "settings",
    version: FIRST_VERSION,
    fallback: () => new Map(),
    read: inFirstVersion(settingsOf),
    write: settings => Object.fromEntries(settings),
};

export const CONTROLS_DOCUMENT: SaveDocument<SavedControls> = {
    key: "controls",
    version: FIRST_VERSION,
    fallback: () => ({[ControlDevice.Key]: new Map(), [ControlDevice.Pad]: new Map()}),
    read: inFirstVersion(controlsOf),
    write: controls => ({[ControlDevice.Key]: Object.fromEntries(controls[ControlDevice.Key]), [ControlDevice.Pad]: Object.fromEntries(controls[ControlDevice.Pad])}),
};
