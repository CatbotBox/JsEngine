export interface ShopRecordEntry {
    readonly days: number;
    readonly goldLeft: number;
}

export type ShopRecordBook = Map<string, ShopRecordEntry[]>;

export type ShopRecordBookData = Readonly<Record<string, readonly ShopRecordEntry[]>>;

export const NOT_RANKED = -1;
export const FIRST_RANK = 0;

const NO_ENTRIES: readonly ShopRecordEntry[] = [];
const NOT_FOUND = -1;
const FIRST_DAY = 1;
const NO_GOLD = 0;

export function emptyShopRecordBook(): ShopRecordBook {
    return new Map();
}

export function recordTableOf(book: ShopRecordBook, difficulty: string): readonly ShopRecordEntry[] {
    return book.get(difficulty) ?? NO_ENTRIES;
}

function ranksAbove(entry: ShopRecordEntry, existing: ShopRecordEntry): boolean {
    return entry.days < existing.days || (entry.days === existing.days && entry.goldLeft > existing.goldLeft);
}

function inRankOrder(left: ShopRecordEntry, right: ShopRecordEntry): number {
    return left.days - right.days || right.goldLeft - left.goldLeft;
}

export function addShopRecord(book: ShopRecordBook, difficulty: string, entry: ShopRecordEntry, tableSize: number): number {
    const table = book.get(difficulty) ?? [];
    const above = table.findIndex(existing => ranksAbove(entry, existing));
    const rank = above === NOT_FOUND ? table.length : above;
    if (rank >= tableSize) return NOT_RANKED;
    table.splice(rank, 0, entry);
    table.length = Math.min(table.length, tableSize);
    book.set(difficulty, table);
    return rank;
}

export function shopRecordBookData(book: ShopRecordBook): ShopRecordBookData {
    return Object.fromEntries(book);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWholeNumberFrom(value: unknown, lowest: number): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= lowest;
}

function entryOf(value: unknown): ShopRecordEntry | undefined {
    if (!isRecord(value)) return undefined;
    const {days, goldLeft} = value;
    if (!isWholeNumberFrom(days, FIRST_DAY) || !isWholeNumberFrom(goldLeft, NO_GOLD)) return undefined;
    return {days, goldLeft};
}

export function shopRecordBookOf(data: unknown): ShopRecordBook | undefined {
    if (!isRecord(data)) return undefined;
    const book = emptyShopRecordBook();
    for (const [difficulty, entries] of Object.entries(data)) {
        if (!Array.isArray(entries)) return undefined;
        const table: ShopRecordEntry[] = [];
        for (const each of entries) {
            const entry = entryOf(each);
            if (entry === undefined) return undefined;
            table.push(entry);
        }
        book.set(difficulty, table.sort(inRankOrder));
    }
    return book;
}
