import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {NOT_RANKED, saveDataOf} from "@jsengine/engine/saveData";
import type {SaveDocument} from "@jsengine/engine/saveData";
import {TanksConfig, TanksRunOptions} from "../../generated/resources";
import {addReachedStage, addStageStars, noCampaignProgress} from "./campaignProgress";
import type {CampaignProgress} from "./campaignProgress";
import {addHighScore, emptyHighScoreTables} from "./highScores";
import type {HighScoreEntry, HighScoreTables} from "./highScores";
import {noLifetimeStats} from "./lifetimeStats";
import type {LifetimeStats} from "./lifetimeStats";
import {CAMPAIGN_DOCUMENT, COOP_HIGH_SCORES_DOCUMENT, COOP_SURVIVAL_HIGH_SCORES_DOCUMENT, HIGH_SCORES_DOCUMENT, noUnlocks, RUN_OPTIONS_DOCUMENT, SEEN_BOT_STYLES_DOCUMENT, STATS_DOCUMENT, SURVIVAL_HIGH_SCORES_DOCUMENT, TIPS_DOCUMENT, UNLOCKS_DOCUMENT} from "./saveDocuments";
import type {TanksUnlocks} from "./saveDocuments";
import type {StageStars} from "./stageStars";
import {unlockedDifficultyUpTo} from "./unlocks";

export const RecordTable = {
    Solo: "solo",
    Coop: "coop",
    Survival: "survival",
    CoopSurvival: "coopSurvival",
} as const;

export type RecordTable = typeof RecordTable[keyof typeof RecordTable];

export const RECORD_TABLES: readonly RecordTable[] = [RecordTable.Solo, RecordTable.Coop, RecordTable.Survival, RecordTable.CoopSurvival];

const NEXT_TABLE = 1;
const NO_ENTRIES = 0;

export interface NewRecord {
    readonly table: RecordTable;
    readonly difficulty: string;
    readonly rank: number;
}

export class TanksProgress extends Resource {
    public unlocks: TanksUnlocks = noUnlocks();
    public campaign: CampaignProgress = noCampaignProgress();
    public highScores: HighScoreTables = emptyHighScoreTables();
    public coopHighScores: HighScoreTables = emptyHighScoreTables();
    public survivalHighScores: HighScoreTables = emptyHighScoreTables();
    public coopSurvivalHighScores: HighScoreTables = emptyHighScoreTables();
    public seenTips = false;
    public seenBotStyles: Set<string> = new Set();
    public stats: LifetimeStats = noLifetimeStats();
    public newRecord: NewRecord | undefined = undefined;
    public readonly unlockedThisRun: string[] = [];
    public runBoard: LeaderboardKey | undefined = undefined;
    public revision = 0;
}

export function hasPlayedBefore(progress: TanksProgress): boolean {
    return progress.seenTips || progress.unlocks.difficulties.size > NO_ENTRIES || progress.campaign.size > NO_ENTRIES
        || RECORD_TABLES.some(table => highScoresOf(progress, table).size > NO_ENTRIES);
}

export function tanksProgressOf(world: World): TanksProgress {
    return world.resources.getOrCreate(TanksProgress);
}

export function forgetRunResults(progress: TanksProgress): void {
    progress.newRecord = undefined;
    progress.unlockedThisRun.length = 0;
    progress.runBoard = undefined;
}

export function unlockDifficulty(world: World, name: string): boolean {
    const progress = tanksProgressOf(world), names = progress.unlocks.difficulties;
    if (names.has(name)) return false;
    names.add(name);
    progress.unlockedThisRun.push(name);
    progress.revision++;
    saveDataOf(world).save(UNLOCKS_DOCUMENT, progress.unlocks);
    return true;
}

function saveCampaign(world: World): void {
    const progress = tanksProgressOf(world);
    progress.revision++;
    saveDataOf(world).save(CAMPAIGN_DOCUMENT, progress.campaign);
}

export function reachStage(world: World, difficulty: string, stageNumber: number): void {
    if (addReachedStage(tanksProgressOf(world).campaign, difficulty, stageNumber)) saveCampaign(world);
}

export function earnStageStars(world: World, difficulty: string, stage: number, stars: StageStars): void {
    if (addStageStars(tanksProgressOf(world).campaign, difficulty, stage, stars)) saveCampaign(world);
}

export function highScoresOf(progress: TanksProgress, table: RecordTable): HighScoreTables {
    switch (table) {
        case RecordTable.Solo:
            return progress.highScores;
        case RecordTable.Coop:
            return progress.coopHighScores;
        case RecordTable.Survival:
            return progress.survivalHighScores;
        case RecordTable.CoopSurvival:
            return progress.coopSurvivalHighScores;
    }
}

function highScoresDocumentOf(table: RecordTable): SaveDocument<HighScoreTables> {
    switch (table) {
        case RecordTable.Solo:
            return HIGH_SCORES_DOCUMENT;
        case RecordTable.Coop:
            return COOP_HIGH_SCORES_DOCUMENT;
        case RecordTable.Survival:
            return SURVIVAL_HIGH_SCORES_DOCUMENT;
        case RecordTable.CoopSurvival:
            return COOP_SURVIVAL_HIGH_SCORES_DOCUMENT;
    }
}

export function isSurvivalTable(table: RecordTable): boolean {
    return table === RecordTable.Survival || table === RecordTable.CoopSurvival;
}

export function nextRecordTable(table: RecordTable): RecordTable {
    return RECORD_TABLES[(RECORD_TABLES.indexOf(table) + NEXT_TABLE) % RECORD_TABLES.length];
}

export function recordHighScore(world: World, table: RecordTable, difficulty: string, entry: HighScoreEntry, tableSize: number): number {
    const progress = tanksProgressOf(world), tables = highScoresOf(progress, table);
    const rank = addHighScore(tables, difficulty, entry, tableSize);
    if (rank === NOT_RANKED) return rank;
    progress.newRecord = {table, difficulty, rank};
    progress.revision++;
    saveDataOf(world).save(highScoresDocumentOf(table), tables);
    return rank;
}

export function markTipsSeen(world: World): void {
    const progress = tanksProgressOf(world);
    if (progress.seenTips) return;
    progress.seenTips = true;
    saveDataOf(world).save(TIPS_DOCUMENT, {seen: true});
}

export function markBotStyleSeen(world: World, name: string): void {
    const seen = tanksProgressOf(world).seenBotStyles;
    seen.add(name);
    saveDataOf(world).save(SEEN_BOT_STYLES_DOCUMENT, {styles: seen});
}

export function saveLifetimeStats(world: World): void {
    saveDataOf(world).save(STATS_DOCUMENT, tanksProgressOf(world).stats);
}

export function saveRunOptions(world: World): void {
    const config = world.resources.get(TanksConfig), options = world.resources.tryGet(TanksRunOptions);
    const difficulty = options === undefined ? undefined : config.difficulties[options.difficulty];
    if (options !== undefined && difficulty !== undefined) saveDataOf(world).save(RUN_OPTIONS_DOCUMENT, {difficulty: difficulty.name, run: options.run});
}

export function keepRunOptionsUnlocked(world: World): void {
    const config = world.resources.get(TanksConfig), options = world.resources.tryGet(TanksRunOptions);
    if (options !== undefined) options.difficulty = unlockedDifficultyUpTo(config, tanksProgressOf(world).unlocks, options.difficulty);
}
