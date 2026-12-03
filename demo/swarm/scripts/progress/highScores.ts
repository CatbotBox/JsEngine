export const HighScoreMode = {
    Solo: "solo",
    Coop: "coop",
} as const;

export type HighScoreMode = typeof HighScoreMode[keyof typeof HighScoreMode];

export interface HighScoreEntry {
    readonly score: number;
    readonly wave: number;
    readonly ship: string;
    readonly bestCombo: number;
    readonly date: string;
}

export type HighScoreTables = Map<string, HighScoreEntry[]>;

export interface HighScoreBook {
    readonly solo: HighScoreTables;
    readonly coop: HighScoreTables;
}

export interface HighScoreBookData {
    readonly solo: Readonly<Record<string, readonly HighScoreEntry[]>>;
    readonly coop: Readonly<Record<string, readonly HighScoreEntry[]>>;
}

export const NOT_RANKED = -1;

const NO_ENTRIES: readonly HighScoreEntry[] = [];
const LOWEST_SCORE = 0;

export function emptyHighScoreBook(): HighScoreBook {
    return {solo: new Map(), coop: new Map()};
}

export function highScoreTable(book: HighScoreBook, mode: HighScoreMode, difficulty: string): readonly HighScoreEntry[] {
    return book[mode].get(difficulty) ?? NO_ENTRIES;
}

export function addHighScore(book: HighScoreBook, mode: HighScoreMode, difficulty: string, entry: HighScoreEntry, tableSize: number): number {
    const table = book[mode].get(difficulty) ?? [];
    const above = table.findIndex(existing => entry.score > existing.score);
    const rank = above < 0 ? table.length : above;
    if (rank >= tableSize) return NOT_RANKED;
    table.splice(rank, 0, entry);
    table.length = Math.min(table.length, tableSize);
    book[mode].set(difficulty, table);
    return rank;
}

export function highScoreBookData(book: HighScoreBook): HighScoreBookData {
    return {solo: Object.fromEntries(book.solo), coop: Object.fromEntries(book.coop)};
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= LOWEST_SCORE;
}

function entryOf(value: unknown): HighScoreEntry | undefined {
    if (!isRecord(value)) return undefined;
    const {score, wave, ship, bestCombo, date} = value;
    if (!isCount(score) || !isCount(wave) || !isCount(bestCombo) || typeof ship !== "string" || typeof date !== "string") return undefined;
    return {score, wave, ship, bestCombo, date};
}

function tablesOf(value: unknown): HighScoreTables | undefined {
    if (!isRecord(value)) return undefined;
    const tables: HighScoreTables = new Map();
    for (const [difficulty, entries] of Object.entries(value)) {
        if (!Array.isArray(entries)) return undefined;
        const table: HighScoreEntry[] = [];
        for (const each of entries) {
            const entry = entryOf(each);
            if (entry === undefined) return undefined;
            table.push(entry);
        }
        tables.set(difficulty, table.sort((a, b) => b.score - a.score));
    }
    return tables;
}

export function highScoreBookOf(data: unknown): HighScoreBook | undefined {
    if (!isRecord(data)) return undefined;
    const solo = tablesOf(data.solo), coop = tablesOf(data.coop);
    return solo === undefined || coop === undefined ? undefined : {solo, coop};
}
