export interface HighScoreEntry {
    readonly score: number;
    readonly stage: number;
    readonly kills: number;
    readonly date: string;
}

export type HighScoreTables = Map<string, HighScoreEntry[]>;

export type HighScoreTablesData = Readonly<Record<string, readonly HighScoreEntry[]>>;

export const NOT_RANKED = -1;

const NO_ENTRIES: readonly HighScoreEntry[] = [];
const LOWEST_COUNT = 0;

export function emptyHighScoreTables(): HighScoreTables {
    return new Map();
}

export function highScoreTableOf(tables: HighScoreTables, difficulty: string): readonly HighScoreEntry[] {
    return tables.get(difficulty) ?? NO_ENTRIES;
}

export function addHighScore(tables: HighScoreTables, difficulty: string, entry: HighScoreEntry, tableSize: number): number {
    const table = tables.get(difficulty) ?? [];
    const above = table.findIndex(existing => entry.score > existing.score);
    const rank = above < 0 ? table.length : above;
    if (rank >= tableSize) return NOT_RANKED;
    table.splice(rank, 0, entry);
    table.length = Math.min(table.length, tableSize);
    tables.set(difficulty, table);
    return rank;
}

export function trimHighScoreTables(tables: HighScoreTables, tableSize: number): HighScoreTables {
    for (const table of tables.values()) table.length = Math.min(table.length, tableSize);
    return tables;
}

export function highScoreTablesData(tables: HighScoreTables): HighScoreTablesData {
    return Object.fromEntries(tables);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= LOWEST_COUNT;
}

function entryOf(value: unknown): HighScoreEntry | undefined {
    if (!isRecord(value)) return undefined;
    const {score, stage, kills, date} = value;
    if (!isCount(score) || !isCount(stage) || !isCount(kills) || typeof date !== "string") return undefined;
    return {score, stage, kills, date};
}

export function highScoreTablesOf(data: unknown): HighScoreTables | undefined {
    if (!isRecord(data)) return undefined;
    const tables: HighScoreTables = new Map();
    for (const [difficulty, entries] of Object.entries(data)) {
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
