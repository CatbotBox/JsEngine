import type {SaveDocument} from "@jsengine/engine/saveData";
import {MarbleMedal} from "../generated/config";

export interface LevelRecord {
    readonly bestTimeMs: number;
    readonly fewestFalls: number;
    readonly bestMedal: MarbleMedal;
    readonly mostGems: number;
}

export interface SavedSettings {
    readonly musicVolumePercent: number;
    readonly effectsVolumePercent: number;
    readonly tiltSensitivityPercent: number;
    readonly invertTiltForward: boolean;
    readonly uiSizePercent: number;
    readonly fullscreen: boolean;
}

export interface MarbleProgressData {
    readonly records: Map<string, LevelRecord>;
    readonly unlocked: Set<string>;
    settings: SavedSettings | undefined;
}

export const RECORDS_ONLY_VERSION = 1;
export const WITH_SETTINGS_VERSION = 2;
const WITH_GEMS_VERSION = 3;
const PROGRESS_KEY = "progress";
const NO_MS = 0;
const NO_COUNT = 0;
const NO_SAVED_SETTINGS = null;
export const MEDALS_BY_RANK: readonly MarbleMedal[] = [MarbleMedal.None, MarbleMedal.Bronze, MarbleMedal.Silver, MarbleMedal.Gold];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTextList(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}

function isMedal(value: unknown): value is MarbleMedal {
    return MEDALS_BY_RANK.includes(value as MarbleMedal);
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= NO_COUNT;
}

function isDuration(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= NO_MS;
}

function savedGemsOf(data: Record<string, unknown>, storedVersion: number): number | undefined {
    if (storedVersion < WITH_GEMS_VERSION) return NO_COUNT;
    return isCount(data.mostGems) ? data.mostGems : undefined;
}

function levelRecordOf(data: unknown, storedVersion: number): LevelRecord | undefined {
    if (!isRecord(data) || !isDuration(data.bestTimeMs) || !isCount(data.fewestFalls) || !isMedal(data.bestMedal)) return undefined;
    const mostGems = savedGemsOf(data, storedVersion);
    if (mostGems === undefined) return undefined;
    return {bestTimeMs: data.bestTimeMs, fewestFalls: data.fewestFalls, bestMedal: data.bestMedal, mostGems};
}

function savedSettingsOf(data: unknown): SavedSettings | undefined {
    if (!isRecord(data)) return undefined;
    const {musicVolumePercent, effectsVolumePercent, tiltSensitivityPercent, invertTiltForward, uiSizePercent, fullscreen} = data;
    if (!isCount(musicVolumePercent) || !isCount(effectsVolumePercent) || !isCount(tiltSensitivityPercent) || !isCount(uiSizePercent)) return undefined;
    if (typeof invertTiltForward !== "boolean" || typeof fullscreen !== "boolean") return undefined;
    return {musicVolumePercent, effectsVolumePercent, tiltSensitivityPercent, invertTiltForward, uiSizePercent, fullscreen};
}

function progressDataOf(data: unknown, storedVersion: number): MarbleProgressData | undefined {
    if (!isRecord(data) || !isRecord(data.levels) || !isTextList(data.unlocked)) return undefined;
    const records = new Map<string, LevelRecord>();
    for (const [levelId, saved] of Object.entries(data.levels)) {
        const record = levelRecordOf(saved, storedVersion);
        if (record === undefined) return undefined;
        records.set(levelId, record);
    }
    const settings = storedVersion >= WITH_SETTINGS_VERSION ? savedSettingsOf(data.settings) : undefined;
    return {records, unlocked: new Set(data.unlocked), settings};
}

function isReadableVersion(storedVersion: number): boolean {
    return storedVersion >= RECORDS_ONLY_VERSION && storedVersion <= WITH_GEMS_VERSION;
}

export function noProgress(): MarbleProgressData {
    return {records: new Map(), unlocked: new Set(), settings: undefined};
}

export const PROGRESS_DOCUMENT: SaveDocument<MarbleProgressData> = {
    key: PROGRESS_KEY,
    version: WITH_GEMS_VERSION,
    fallback: noProgress,
    read: (data, storedVersion) => isReadableVersion(storedVersion) ? progressDataOf(data, storedVersion) : undefined,
    write: progress => ({levels: Object.fromEntries(progress.records), unlocked: [...progress.unlocked], settings: progress.settings ?? NO_SAVED_SETTINGS}),
};
