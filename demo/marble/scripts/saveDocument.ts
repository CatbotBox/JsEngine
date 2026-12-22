import type {SaveDocument} from "@jsengine/engine/saveData";
import {MarbleMedal} from "../generated/config";
import {ghostTrackOf, savedGhostTrackOf} from "./ghostTrack";
import type {GhostTrack} from "./ghostTrack";
import {byTime, UNKNOWN_RUN} from "./rankedRuns";
import type {MarathonRun, RankedRun} from "./rankedRuns";

export interface LevelRecord {
    readonly bestTimeMs: number;
    readonly fewestFalls: number;
    readonly bestMedal: MarbleMedal;
    readonly mostGems: number;
    readonly topRuns: readonly RankedRun[];
}

export interface SavedSettings {
    readonly musicVolumePercent: number;
    readonly effectsVolumePercent: number;
    readonly tiltSensitivityPercent: number;
    readonly invertTiltForward: boolean;
    readonly uiSizePercent: number;
    readonly fullscreen: boolean;
    readonly showGhost: boolean | undefined;
    readonly screenShakePercent: number | undefined;
    readonly fullEffects: boolean | undefined;
}

export interface MarbleStats {
    playTimeMs: number;
    falls: number;
    marathonsFinished: number;
    runCount: number;
}

export interface LevelSetMarathon {
    readonly levelIds: readonly string[];
    readonly runs: MarathonRun[];
}

export interface MarbleProgressData {
    readonly records: Map<string, LevelRecord>;
    readonly unlocked: Set<string>;
    readonly ghosts: Map<string, GhostTrack>;
    settings: SavedSettings | undefined;
    marathonRuns: MarathonRun[];
    setMarathons: LevelSetMarathon[];
    stats: MarbleStats;
    readonly seenTips: Set<string>;
}

export const RECORDS_ONLY_VERSION = 1;
export const WITH_SETTINGS_VERSION = 2;
export const WITH_GEMS_VERSION = 3;
export const WITH_GHOSTS_VERSION = 4;
const WITH_TOP_RUNS_VERSION = 5;
const PROGRESS_KEY = "progress";
const NO_MS = 0;
const NO_COUNT = 0;
const NO_SAVED_SETTINGS = null;
const NO_TIPS: readonly string[] = [];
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

function isDurationList(value: unknown): value is number[] {
    return Array.isArray(value) && value.every(isDuration);
}

function savedGemsOf(data: Record<string, unknown>, storedVersion: number): number | undefined {
    if (storedVersion < WITH_GEMS_VERSION) return NO_COUNT;
    return isCount(data.mostGems) ? data.mostGems : undefined;
}

function rankedRunOf(data: unknown): RankedRun | undefined {
    if (!isRecord(data)) return undefined;
    const {timeMs, falls, gems, run, date} = data;
    if (!isDuration(timeMs) || !isCount(falls) || !isCount(gems) || !isCount(run)) return undefined;
    return typeof date === "string" ? {timeMs, falls, gems, run, date} : {timeMs, falls, gems, run};
}

function marathonRunOf(data: unknown): MarathonRun | undefined {
    const run = rankedRunOf(data);
    if (run === undefined || !isRecord(data) || !isDurationList(data.splitsMs)) return undefined;
    return {...run, splitsMs: data.splitsMs};
}

function runListOf<Run extends RankedRun>(data: unknown, runOf: (saved: unknown) => Run | undefined): Run[] | undefined {
    if (!Array.isArray(data)) return undefined;
    const runs: Run[] = [];
    for (const saved of data) {
        const run = runOf(saved);
        if (run === undefined) return undefined;
        runs.push(run);
    }
    return runs.sort(byTime);
}

function topRunsOf(data: Record<string, unknown>, storedVersion: number, best: RankedRun): readonly RankedRun[] | undefined {
    if (storedVersion < WITH_TOP_RUNS_VERSION) return [best];
    return runListOf(data.topRuns, rankedRunOf);
}

function levelRecordOf(data: unknown, storedVersion: number): LevelRecord | undefined {
    if (!isRecord(data) || !isDuration(data.bestTimeMs) || !isCount(data.fewestFalls) || !isMedal(data.bestMedal)) return undefined;
    const mostGems = savedGemsOf(data, storedVersion);
    if (mostGems === undefined) return undefined;
    const topRuns = topRunsOf(data, storedVersion, {timeMs: data.bestTimeMs, falls: data.fewestFalls, gems: mostGems, run: UNKNOWN_RUN});
    if (topRuns === undefined) return undefined;
    return {bestTimeMs: data.bestTimeMs, fewestFalls: data.fewestFalls, bestMedal: data.bestMedal, mostGems, topRuns};
}

function flagOrUndefined(value: unknown): boolean | undefined {
    return typeof value === "boolean" ? value : undefined;
}

function savedSettingsOf(data: unknown): SavedSettings | undefined {
    if (!isRecord(data)) return undefined;
    const {musicVolumePercent, effectsVolumePercent, tiltSensitivityPercent, invertTiltForward, uiSizePercent, fullscreen, showGhost, screenShakePercent, fullEffects} = data;
    if (!isCount(musicVolumePercent) || !isCount(effectsVolumePercent) || !isCount(tiltSensitivityPercent) || !isCount(uiSizePercent)) return undefined;
    if (typeof invertTiltForward !== "boolean" || typeof fullscreen !== "boolean") return undefined;
    return {
        musicVolumePercent, effectsVolumePercent, tiltSensitivityPercent, invertTiltForward, uiSizePercent, fullscreen,
        showGhost: flagOrUndefined(showGhost),
        screenShakePercent: isCount(screenShakePercent) ? screenShakePercent : undefined,
        fullEffects: flagOrUndefined(fullEffects),
    };
}

function savedGhostsOf(data: unknown, storedVersion: number): Map<string, GhostTrack> {
    const ghosts = new Map<string, GhostTrack>();
    if (storedVersion < WITH_GHOSTS_VERSION || !isRecord(data)) return ghosts;
    for (const [levelId, saved] of Object.entries(data)) {
        const track = ghostTrackOf(saved);
        if (track !== undefined) ghosts.set(levelId, track);
    }
    return ghosts;
}

function savedGhostsFrom(ghosts: ReadonlyMap<string, GhostTrack>): Record<string, unknown> {
    const saved: Record<string, unknown> = {};
    for (const [levelId, track] of ghosts) saved[levelId] = savedGhostTrackOf(track);
    return saved;
}

export function noStats(): MarbleStats {
    return {playTimeMs: NO_MS, falls: NO_COUNT, marathonsFinished: NO_COUNT, runCount: NO_COUNT};
}

function savedStatsOf(data: unknown, storedVersion: number): MarbleStats | undefined {
    if (storedVersion < WITH_TOP_RUNS_VERSION) return noStats();
    if (!isRecord(data)) return undefined;
    const {playTimeMs, falls, marathonsFinished, runCount} = data;
    if (!isDuration(playTimeMs) || !isCount(falls) || !isCount(marathonsFinished) || !isCount(runCount)) return undefined;
    return {playTimeMs, falls, marathonsFinished, runCount};
}

function savedMarathonRunsOf(data: unknown, storedVersion: number): MarathonRun[] | undefined {
    if (storedVersion < WITH_TOP_RUNS_VERSION) return [];
    return isRecord(data) ? runListOf(data.topRuns, marathonRunOf) : undefined;
}

function savedSetMarathonsOf(data: unknown): LevelSetMarathon[] {
    if (!isRecord(data) || !Array.isArray(data.levelSets)) return [];
    const marathons: LevelSetMarathon[] = [];
    for (const saved of data.levelSets) {
        const runs = isRecord(saved) ? runListOf(saved.topRuns, marathonRunOf) : undefined;
        if (runs !== undefined && isTextList(saved.levels)) marathons.push({levelIds: saved.levels, runs});
    }
    return marathons;
}

function progressDataOf(data: unknown, storedVersion: number): MarbleProgressData | undefined {
    if (!isRecord(data) || !isRecord(data.levels) || !isTextList(data.unlocked)) return undefined;
    const records = new Map<string, LevelRecord>();
    for (const [levelId, saved] of Object.entries(data.levels)) {
        const record = levelRecordOf(saved, storedVersion);
        if (record === undefined) return undefined;
        records.set(levelId, record);
    }
    const marathonRuns = savedMarathonRunsOf(data.marathon, storedVersion), stats = savedStatsOf(data.stats, storedVersion);
    if (marathonRuns === undefined || stats === undefined) return undefined;
    const settings = storedVersion >= WITH_SETTINGS_VERSION ? savedSettingsOf(data.settings) : undefined;
    return {records, unlocked: new Set(data.unlocked), ghosts: savedGhostsOf(data.ghosts, storedVersion), settings, marathonRuns, setMarathons: savedSetMarathonsOf(data.marathon), stats, seenTips: new Set(isTextList(data.seenTips) ? data.seenTips : NO_TIPS)};
}

function isReadableVersion(storedVersion: number): boolean {
    return storedVersion >= RECORDS_ONLY_VERSION && storedVersion <= WITH_TOP_RUNS_VERSION;
}

export function noProgress(): MarbleProgressData {
    return {records: new Map(), unlocked: new Set(), ghosts: new Map(), settings: undefined, marathonRuns: [], setMarathons: [], stats: noStats(), seenTips: new Set()};
}

export const PROGRESS_DOCUMENT: SaveDocument<MarbleProgressData> = {
    key: PROGRESS_KEY,
    version: WITH_TOP_RUNS_VERSION,
    fallback: noProgress,
    read: (data, storedVersion) => isReadableVersion(storedVersion) ? progressDataOf(data, storedVersion) : undefined,
    write: progress => ({
        levels: Object.fromEntries(progress.records),
        unlocked: [...progress.unlocked],
        settings: progress.settings ?? NO_SAVED_SETTINGS,
        ghosts: savedGhostsFrom(progress.ghosts),
        marathon: {topRuns: progress.marathonRuns, levelSets: progress.setMarathons.map(({levelIds, runs}) => ({levels: levelIds, topRuns: runs}))},
        stats: progress.stats,
        seenTips: [...progress.seenTips],
    }),
};
