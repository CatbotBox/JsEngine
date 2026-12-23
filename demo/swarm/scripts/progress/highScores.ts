import {insertRanked, NOT_RANKED, SAVED_COUNT, SAVED_TEXT, savedList, savedMap, savedRecord} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";

export const HighScoreMode = {
    Solo: "solo",
    Coop: "coop",
} as const;

export type HighScoreMode = typeof HighScoreMode[keyof typeof HighScoreMode];

const ENTRY = savedRecord({score: SAVED_COUNT, wave: SAVED_COUNT, ship: SAVED_TEXT, bestCombo: SAVED_COUNT, date: SAVED_TEXT});
const TABLES = savedMap(savedList(ENTRY));
export const HIGH_SCORE_BOOK = savedRecord({solo: TABLES, coop: TABLES});

export type HighScoreEntry = Readonly<SavedIn<typeof ENTRY>>;

export type HighScoreBook = SavedIn<typeof HIGH_SCORE_BOOK>;

const NO_ENTRIES: readonly HighScoreEntry[] = [];

export function emptyHighScoreBook(): HighScoreBook {
    return {solo: new Map(), coop: new Map()};
}

export function highScoreTable(book: HighScoreBook, mode: HighScoreMode, difficulty: string): readonly HighScoreEntry[] {
    return book[mode].get(difficulty) ?? NO_ENTRIES;
}

function byScore(first: HighScoreEntry, second: HighScoreEntry): number {
    return second.score - first.score;
}

export function addHighScore(book: HighScoreBook, mode: HighScoreMode, difficulty: string, entry: HighScoreEntry, tableSize: number): number {
    const table = book[mode].get(difficulty) ?? [], rank = insertRanked(table, entry, byScore, tableSize);
    if (rank !== NOT_RANKED) book[mode].set(difficulty, table);
    return rank;
}
