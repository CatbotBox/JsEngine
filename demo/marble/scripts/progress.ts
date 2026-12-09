import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import type {SaveDocument} from "@jsengine/engine/saveData";
import {MarbleMedal, MarbleRecord} from "../generated/config";
import type {MarbleConfig, MarbleState, MedalTimes} from "../generated/config";
import {FIRST_LEVEL_INDEX, levelIndexAfter} from "./levels";

export interface LevelRecord {
    readonly bestTimeMs: number;
    readonly fewestFalls: number;
    readonly bestMedal: MarbleMedal;
}

export interface MarbleProgressData {
    readonly records: Map<string, LevelRecord>;
    readonly unlocked: Set<string>;
}

const FIRST_VERSION = 1;
const PROGRESS_KEY = "progress";
const NO_MS = 0;
const NO_FALLS = 0;
const MEDALS_BY_RANK: readonly MarbleMedal[] = [MarbleMedal.None, MarbleMedal.Bronze, MarbleMedal.Silver, MarbleMedal.Gold];
const NEXT_RANK = 1;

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
    return typeof value === "number" && Number.isInteger(value) && value >= NO_FALLS;
}

function isDuration(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= NO_MS;
}

function levelRecordOf(data: unknown): LevelRecord | undefined {
    if (!isRecord(data) || !isDuration(data.bestTimeMs) || !isCount(data.fewestFalls) || !isMedal(data.bestMedal)) return undefined;
    return {bestTimeMs: data.bestTimeMs, fewestFalls: data.fewestFalls, bestMedal: data.bestMedal};
}

function progressDataOf(data: unknown): MarbleProgressData | undefined {
    if (!isRecord(data) || !isRecord(data.levels) || !isTextList(data.unlocked)) return undefined;
    const records = new Map<string, LevelRecord>();
    for (const [levelId, saved] of Object.entries(data.levels)) {
        const record = levelRecordOf(saved);
        if (record === undefined) return undefined;
        records.set(levelId, record);
    }
    return {records, unlocked: new Set(data.unlocked)};
}

export function noProgress(): MarbleProgressData {
    return {records: new Map(), unlocked: new Set()};
}

export const PROGRESS_DOCUMENT: SaveDocument<MarbleProgressData> = {
    key: PROGRESS_KEY,
    version: FIRST_VERSION,
    fallback: noProgress,
    read: (data, storedVersion) => storedVersion === FIRST_VERSION ? progressDataOf(data) : undefined,
    write: progress => ({levels: Object.fromEntries(progress.records), unlocked: [...progress.unlocked]}),
};

export class MarbleProgress extends Resource {
    public data: MarbleProgressData = noProgress();
    public revision = 0;
}

function saveDataOf(world: World): SaveData {
    return world.resources.getOrCreate(SaveData);
}

export function marbleProgressOf(world: World): MarbleProgress {
    const loaded = world.resources.tryGet(MarbleProgress);
    if (loaded !== undefined) return loaded;
    const progress = world.resources.insert(new MarbleProgress());
    progress.data = saveDataOf(world).load(PROGRESS_DOCUMENT);
    return progress;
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
    const level = config.levels[levelIndex];
    return level !== undefined && progress.unlocked.has(level.id);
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

function unlockLevelAfter(config: MarbleConfig, progress: MarbleProgressData, levelIndex: number): boolean {
    const next = config.levels[levelIndexAfter(levelIndex)];
    if (next === undefined || progress.unlocked.has(next.id)) return false;
    progress.unlocked.add(next.id);
    return true;
}

function recordOf(previousOrUndefined: LevelRecord | undefined, elapsedMs: number, falls: number, medal: MarbleMedal): LevelRecord {
    if (previousOrUndefined === undefined) return {bestTimeMs: elapsedMs, fewestFalls: falls, bestMedal: medal};
    return {
        bestTimeMs: Math.min(previousOrUndefined.bestTimeMs, elapsedMs),
        fewestFalls: Math.min(previousOrUndefined.fewestFalls, falls),
        bestMedal: betterMedal(previousOrUndefined.bestMedal, medal),
    };
}

function improves(record: LevelRecord, previous: LevelRecord): boolean {
    return record.bestTimeMs < previous.bestTimeMs || record.fewestFalls < previous.fewestFalls || record.bestMedal !== previous.bestMedal;
}

export function recordLevelResult(world: World, config: MarbleConfig, state: MarbleState): void {
    const level = config.levels[state.levelIndex];
    if (level === undefined) return;
    const progress = marbleProgressOf(world), data = progress.data;
    const previous = data.records.get(level.id);
    state.medal = medalFor(level.medalTimes, state.elapsedMs);
    const record = recordOf(previous, state.elapsedMs, state.falls, state.medal);
    if (previous === undefined) state.record = MarbleRecord.FirstClear;
    else state.record = improves(record, previous) ? MarbleRecord.NewBest : MarbleRecord.None;
    const unlocked = unlockLevelAfter(config, data, state.levelIndex);
    if (state.record === MarbleRecord.None && !unlocked) return;
    data.records.set(level.id, record);
    progress.revision++;
    saveDataOf(world).save(PROGRESS_DOCUMENT, data);
}
