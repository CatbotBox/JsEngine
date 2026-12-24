import {insertRanked, NOT_RANKED, SAVED_COUNT, savedList, savedMap, savedRecord} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";

const ENTRY = savedRecord({days: SAVED_COUNT, goldLeft: SAVED_COUNT});
export const SHOP_RECORD_BOOK = savedMap(savedList(ENTRY));

export type ShopRecordEntry = Readonly<SavedIn<typeof ENTRY>>;

export type ShopRecordBook = SavedIn<typeof SHOP_RECORD_BOOK>;

export const FIRST_RANK = 0;

const NO_ENTRIES: readonly ShopRecordEntry[] = [];

export function emptyShopRecordBook(): ShopRecordBook {
    return new Map();
}

export function recordTableOf(book: ShopRecordBook, difficulty: string): readonly ShopRecordEntry[] {
    return book.get(difficulty) ?? NO_ENTRIES;
}

function byDaysThenGold(first: ShopRecordEntry, second: ShopRecordEntry): number {
    return first.days - second.days || second.goldLeft - first.goldLeft;
}

export function addShopRecord(book: ShopRecordBook, difficulty: string, entry: ShopRecordEntry, tableSize: number): number {
    const table = book.get(difficulty) ?? [], rank = insertRanked(table, entry, byDaysThenGold, tableSize);
    if (rank !== NOT_RANKED) book.set(difficulty, table);
    return rank;
}
