import {insertRanked, NOT_RANKED, SAVED_COUNT, SAVED_TEXT, savedList, savedMap, savedRecord} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";

const ENTRY = savedRecord({score: SAVED_COUNT, stage: SAVED_COUNT, kills: SAVED_COUNT, date: SAVED_TEXT});
export const HIGH_SCORE_TABLES = savedMap(savedList(ENTRY));

export type HighScoreEntry = Readonly<SavedIn<typeof ENTRY>>;

export type HighScoreTables = SavedIn<typeof HIGH_SCORE_TABLES>;

const NO_ENTRIES: readonly HighScoreEntry[] = [];

export function emptyHighScoreTables(): HighScoreTables {
    return new Map();
}

export function highScoreTableOf(tables: HighScoreTables, difficulty: string): readonly HighScoreEntry[] {
    return tables.get(difficulty) ?? NO_ENTRIES;
}

function byScore(first: HighScoreEntry, second: HighScoreEntry): number {
    return second.score - first.score;
}

export function addHighScore(tables: HighScoreTables, difficulty: string, entry: HighScoreEntry, tableSize: number): number {
    const table = tables.get(difficulty) ?? [], rank = insertRanked(table, entry, byScore, tableSize);
    if (rank !== NOT_RANKED) tables.set(difficulty, table);
    return rank;
}

export function trimHighScoreTables(tables: HighScoreTables, tableSize: number): HighScoreTables {
    for (const table of tables.values()) table.length = Math.min(table.length, tableSize);
    return tables;
}
