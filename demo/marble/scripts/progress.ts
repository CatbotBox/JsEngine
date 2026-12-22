import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import {MarbleConfig, MarbleMedal, MarblePhase, MarbleRecord, MarbleSettings} from "../generated/config";
import type {MarbleMarathon, MarbleState, MedalTimes} from "../generated/config";
import {todayTextOf} from "./calendarDate";
import {raceGhostRunOf} from "./ghostRun";
import {FIRST_LEVEL_INDEX, levelIndexAfter, levelIndexBefore} from "./levels";
import {insertRankedRun} from "./rankedRuns";
import type {RankedRun} from "./rankedRuns";
import {MEDALS_BY_RANK, noProgress, noStats, PROGRESS_DOCUMENT} from "./saveDocument";
import type {LevelRecord, MarbleProgressData, SavedSettings} from "./saveDocument";
import {applySavedSettings} from "./savedSettings";

const NO_MS = 0;
const NO_GEMS = 0;
const NO_FALLS = 0;
const NO_LEVELS = 0;
const NEXT_RANK = 1;

export class MarbleProgress extends Resource {
    public data: MarbleProgressData = noProgress();
    public revision = 0;
    public settingsRevision = 0;
}

function saveDataOf(world: World): SaveData {
    return world.resources.getOrCreate(SaveData);
}

function keepMarathonRunsOver(data: MarbleProgressData, levelCount: number): void {
    data.marathonRuns = data.marathonRuns.filter(run => run.splitsMs.length === levelCount);
}

export function marbleProgressOf(world: World): MarbleProgress {
    const loaded = world.resources.tryGet(MarbleProgress);
    if (loaded !== undefined) return loaded;
    const progress = world.resources.insert(new MarbleProgress());
    progress.data = saveDataOf(world).load(PROGRESS_DOCUMENT);
    keepMarathonRunsOver(progress.data, world.resources.get(MarbleConfig).levels.length);
    applySavedSettings(world, progress.data.settings);
    return progress;
}

export function rememberSettings(world: World, settings: SavedSettings): void {
    const progress = marbleProgressOf(world);
    progress.data.settings = settings;
    progress.settingsRevision++;
    saveDataOf(world).save(PROGRESS_DOCUMENT, progress.data);
}

export function resetProgress(world: World): void {
    const progress = marbleProgressOf(world);
    progress.data.records.clear();
    progress.data.unlocked.clear();
    progress.data.ghosts.clear();
    progress.data.marathonRuns = [];
    progress.data.stats = noStats();
    progress.revision++;
    saveDataOf(world).save(PROGRESS_DOCUMENT, progress.data);
}

export function tipSeen(world: World, tip: string): boolean {
    return marbleProgressOf(world).data.seenTips.has(tip);
}

export function markTipSeen(world: World, tip: string): void {
    const progress = marbleProgressOf(world);
    if (progress.data.seenTips.has(tip)) return;
    progress.data.seenTips.add(tip);
    saveDataOf(world).save(PROGRESS_DOCUMENT, progress.data);
}

export function forgetSeenTips(world: World): void {
    const progress = marbleProgressOf(world);
    progress.data.seenTips.clear();
    saveDataOf(world).save(PROGRESS_DOCUMENT, progress.data);
}

export function medalRank(medal: MarbleMedal): number {
    return MEDALS_BY_RANK.indexOf(medal);
}

export function medalFor(times: MedalTimes, elapsedMs: number): MarbleMedal {
    if (elapsedMs <= times.goldMs) return MarbleMedal.Gold;
    if (elapsedMs <= times.silverMs) return MarbleMedal.Silver;
    return elapsedMs <= times.bronzeMs ? MarbleMedal.Bronze : MarbleMedal.None;
}

export function medalAbove(medal: MarbleMedal): MarbleMedal | undefined {
    return MEDALS_BY_RANK[medalRank(medal) + NEXT_RANK];
}

export function medalTimeMs(times: MedalTimes, medal: MarbleMedal): number {
    if (medal === MarbleMedal.Gold) return times.goldMs;
    return medal === MarbleMedal.Silver ? times.silverMs : times.bronzeMs;
}

function betterMedal(first: MarbleMedal, second: MarbleMedal): MarbleMedal {
    return medalRank(second) > medalRank(first) ? second : first;
}

export function isLevelUnlocked(config: MarbleConfig, progress: MarbleProgressData, levelIndex: number): boolean {
    if (levelIndex === FIRST_LEVEL_INDEX) return true;
    const level = config.levels[levelIndex], previous = config.levels[levelIndexBefore(levelIndex)];
    if (level === undefined) return false;
    return progress.unlocked.has(level.id) || (previous !== undefined && progress.records.has(previous.id));
}

export function levelRecordAt(config: MarbleConfig, progress: MarbleProgressData, levelIndex: number): LevelRecord | undefined {
    const level = config.levels[levelIndex];
    return level === undefined ? undefined : progress.records.get(level.id);
}

export function bestTimesTotalMs(config: MarbleConfig, progress: MarbleProgressData): number {
    let totalMs = NO_MS;
    for (const level of config.levels) totalMs += progress.records.get(level.id)?.bestTimeMs ?? NO_MS;
    return totalMs;
}

export function mostGemsTotal(config: MarbleConfig, progress: MarbleProgressData): number {
    let total = NO_GEMS;
    for (const level of config.levels) total += progress.records.get(level.id)?.mostGems ?? NO_GEMS;
    return total;
}

export function gemCountTotal(config: MarbleConfig): number {
    let total = NO_GEMS;
    for (const level of config.levels) total += level.gemCount;
    return total;
}

export function clearedLevelCount(config: MarbleConfig, progress: MarbleProgressData): number {
    let cleared = NO_LEVELS;
    for (const level of config.levels) {
        if (progress.records.has(level.id)) cleared++;
    }
    return cleared;
}

export function levelsWithMedal(config: MarbleConfig, progress: MarbleProgressData, medal: MarbleMedal): number {
    let count = NO_LEVELS;
    for (const level of config.levels) {
        if (progress.records.get(level.id)?.bestMedal === medal) count++;
    }
    return count;
}

export function everyLevelCleared(config: MarbleConfig, progress: MarbleProgressData): boolean {
    return config.levels.every(level => progress.records.has(level.id));
}

function unlockLevelAfter(config: MarbleConfig, progress: MarbleProgressData, levelIndex: number): boolean {
    const next = config.levels[levelIndexAfter(levelIndex)];
    if (next === undefined || progress.unlocked.has(next.id)) return false;
    progress.unlocked.add(next.id);
    return true;
}

function recordOf(previousOrUndefined: LevelRecord | undefined, state: MarbleState, topRuns: readonly RankedRun[]): LevelRecord {
    const {elapsedMs, falls, medal, gems} = state;
    if (previousOrUndefined === undefined) return {bestTimeMs: elapsedMs, fewestFalls: falls, bestMedal: medal, mostGems: gems, topRuns};
    return {
        bestTimeMs: Math.min(previousOrUndefined.bestTimeMs, elapsedMs),
        fewestFalls: Math.min(previousOrUndefined.fewestFalls, falls),
        bestMedal: betterMedal(previousOrUndefined.bestMedal, medal),
        mostGems: Math.max(previousOrUndefined.mostGems, gems),
        topRuns,
    };
}

function keepGhost(world: World, progress: MarbleProgressData, levelId: string, durationMs: number): void {
    const track = raceGhostRunOf(world).recorder.trackOf(durationMs);
    if (track === undefined) progress.ghosts.delete(levelId);
    else progress.ghosts.set(levelId, track);
}

function recordKindOf(record: LevelRecord, previousOrUndefined: LevelRecord | undefined): MarbleRecord {
    if (previousOrUndefined === undefined) return MarbleRecord.FirstClear;
    if (record.bestTimeMs < previousOrUndefined.bestTimeMs) return MarbleRecord.NewBest;
    if (record.mostGems > previousOrUndefined.mostGems) return MarbleRecord.MostGems;
    return record.fewestFalls < previousOrUndefined.fewestFalls ? MarbleRecord.FewestFalls : MarbleRecord.None;
}

function countAttempt(data: MarbleProgressData, state: MarbleState): void {
    data.stats.playTimeMs += state.elapsedMs;
    data.stats.falls += state.falls;
}

export function recordLevelResult(world: World, config: MarbleConfig, state: MarbleState): void {
    const level = config.levels[state.levelIndex];
    if (level === undefined) return;
    const progress = marbleProgressOf(world), data = progress.data;
    const previous = data.records.get(level.id);
    countAttempt(data, state);
    data.stats.runCount++;
    const run = data.stats.runCount;
    const topRuns = [...previous?.topRuns ?? []];
    state.rank = insertRankedRun(topRuns, {timeMs: state.elapsedMs, falls: state.falls, gems: state.gems, run, date: todayTextOf(world)}, config.records.topRunCount);
    state.medal = medalFor(level.medalTimes, state.elapsedMs);
    const record = recordOf(previous, state, topRuns);
    state.record = recordKindOf(record, previous);
    state.previousBestMs = previous?.bestTimeMs ?? NO_MS;
    unlockLevelAfter(config, data, state.levelIndex);
    if (previous === undefined || state.elapsedMs < previous.bestTimeMs) keepGhost(world, data, level.id, state.elapsedMs);
    data.records.set(level.id, record);
    progress.revision++;
    saveDataOf(world).save(PROGRESS_DOCUMENT, data);
}

export function recordMarathonResult(world: World, config: MarbleConfig, marathon: MarbleMarathon): number {
    const progress = marbleProgressOf(world), data = progress.data;
    data.stats.marathonsFinished++;
    const run = {timeMs: marathon.finishedMs, falls: marathon.finishedFalls, gems: marathon.finishedGems, run: data.stats.marathonsFinished, date: todayTextOf(world), splitsMs: [...marathon.splitsMs]};
    const rank = insertRankedRun(data.marathonRuns, run, config.records.topRunCount);
    progress.revision++;
    saveDataOf(world).save(PROGRESS_DOCUMENT, data);
    return rank;
}

export function recordUnfinishedAttempt(world: World, state: MarbleState): void {
    if (state.phase !== MarblePhase.Playing || (state.elapsedMs === NO_MS && state.falls === NO_FALLS)) return;
    const progress = marbleProgressOf(world);
    countAttempt(progress.data, state);
    progress.revision++;
    saveDataOf(world).save(PROGRESS_DOCUMENT, progress.data);
}

export function loadedSettingsOf(world: World): MarbleSettings {
    marbleProgressOf(world);
    return world.resources.get(MarbleSettings);
}
