import {SAVED_AMOUNT, SAVED_COUNT, SAVED_TEXT, savedAs, savedChoice, savedDocument, savedList, savedMap, savedOptional, savedOr, savedRecord, savedSet} from "@jsengine/engine/saveData";
import type {SavedShape} from "@jsengine/engine/saveData";
import {MarbleMedal} from "../generated/resources";
import {GHOST_TRACK} from "./ghostTrack";
import type {GhostTrack} from "./ghostTrack";
import {UNKNOWN_RUN} from "./rankedRuns";
import type {MarathonRun, RankedRun} from "./rankedRuns";

export interface LevelRecord {
    readonly bestTimeMs: number;
    readonly fewestFalls: number;
    readonly bestMedal: MarbleMedal;
    readonly mostGems: number;
    readonly topRuns: readonly RankedRun[];
}

export interface MarbleStats {
    playTimeMs: number;
    falls: number;
    marathonsFinished: number;
    runCount: number;
}

export interface LevelSetMarathon {
    readonly levels: readonly string[];
    readonly topRuns: MarathonRun[];
}

export interface MarbleProgressData {
    readonly records: Map<string, LevelRecord>;
    readonly unlocked: Set<string>;
    readonly ghosts: Map<string, GhostTrack>;
    marathonRuns: MarathonRun[];
    setMarathons: LevelSetMarathon[];
    stats: MarbleStats;
    readonly seenTips: Set<string>;
}

const TOP_RUNS_VERSION = 5;
const NOTHING = 0;
export const MEDALS_BY_RANK: readonly MarbleMedal[] = [MarbleMedal.None, MarbleMedal.Bronze, MarbleMedal.Silver, MarbleMedal.Gold];

const RUN_FIELDS = {timeMs: SAVED_AMOUNT, falls: SAVED_COUNT, gems: SAVED_COUNT, run: SAVED_COUNT, date: savedOptional(SAVED_TEXT)};
const TOP_RUNS = savedList<RankedRun>(savedRecord(RUN_FIELDS));
const MARATHON_RUNS = savedList<MarathonRun>(savedRecord({...RUN_FIELDS, splitsMs: savedList(SAVED_AMOUNT)}));
const LEVEL_RECORD: SavedShape<LevelRecord> = savedRecord({
    bestTimeMs: SAVED_AMOUNT, fewestFalls: SAVED_COUNT, bestMedal: savedChoice(MEDALS_BY_RANK), mostGems: savedOr(SAVED_COUNT, () => NOTHING), topRuns: savedOr(TOP_RUNS, () => []),
});
const STATS: SavedShape<MarbleStats> = savedRecord({playTimeMs: SAVED_AMOUNT, falls: SAVED_COUNT, marathonsFinished: SAVED_COUNT, runCount: SAVED_COUNT});
const LEVEL_SET_MARATHONS = savedList<LevelSetMarathon>(savedRecord({levels: savedList(SAVED_TEXT), topRuns: MARATHON_RUNS}));
const MARATHON = savedRecord({topRuns: MARATHON_RUNS, levelSets: savedOr(LEVEL_SET_MARATHONS, () => [])});
const PROGRESS = savedRecord({
    levels: savedMap(savedAs(LEVEL_RECORD, withBestRun, record => record)),
    unlocked: savedSet(SAVED_TEXT),
    ghosts: savedOr(savedMap(GHOST_TRACK), () => new Map()),
    marathon: savedOr(MARATHON, () => ({topRuns: [], levelSets: []})),
    stats: savedOr(STATS, noStats),
    seenTips: savedOr(savedSet(SAVED_TEXT), () => new Set()),
});

function withBestRun(record: LevelRecord): LevelRecord {
    const {bestTimeMs, fewestFalls, mostGems, topRuns} = record;
    return topRuns.length > NOTHING ? record : {...record, topRuns: [{timeMs: bestTimeMs, falls: fewestFalls, gems: mostGems, run: UNKNOWN_RUN}]};
}

export function noStats(): MarbleStats {
    return {playTimeMs: NOTHING, falls: NOTHING, marathonsFinished: NOTHING, runCount: NOTHING};
}

export function noProgress(): MarbleProgressData {
    return {records: new Map(), unlocked: new Set(), ghosts: new Map(), marathonRuns: [], setMarathons: [], stats: noStats(), seenTips: new Set()};
}

const PROGRESS_DATA: SavedShape<MarbleProgressData> = savedAs(PROGRESS,
    ({levels, marathon, ...rest}) => ({...rest, records: levels, marathonRuns: marathon.topRuns, setMarathons: marathon.levelSets}),
    ({records, marathonRuns, setMarathons, ...rest}) => ({...rest, levels: records, marathon: {topRuns: marathonRuns, levelSets: setMarathons}}));

export const PROGRESS_DOCUMENT = savedDocument("progress", PROGRESS_DATA, noProgress, TOP_RUNS_VERSION);
