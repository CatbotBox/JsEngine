import {describe, expect, test} from "@jsengine/engine/testing";
import {addShopRecord, emptyShopRecordBook, FIRST_RANK, NOT_RANKED, recordTableOf, shopRecordBookData, shopRecordBookOf} from "./shopRecords";

const EASY = "Easy";
const HARD = "Hard";
const TABLE_SIZE = 3;
const SECOND_RANK = 1;
const THIRD_RANK = 2;
const FAST_DAYS = 5;
const SLOW_DAYS = 9;
const SLOWER_DAYS = 12;
const LITTLE_GOLD = 3;
const MORE_GOLD = 20;
const KEPT_LAST_GOLD = 1;
const NO_DAYS = 0;

describe("shop records", () => {
    test("rank by fewest days, then by more gold left", () => {
        const book = emptyShopRecordBook();
        expect(addShopRecord(book, EASY, {days: SLOW_DAYS, goldLeft: LITTLE_GOLD}, TABLE_SIZE)).toBe(FIRST_RANK);
        expect(addShopRecord(book, EASY, {days: FAST_DAYS, goldLeft: LITTLE_GOLD}, TABLE_SIZE)).toBe(FIRST_RANK);
        expect(addShopRecord(book, EASY, {days: SLOW_DAYS, goldLeft: MORE_GOLD}, TABLE_SIZE)).toBe(SECOND_RANK);
        expect(recordTableOf(book, EASY)).toEqual([
            {days: FAST_DAYS, goldLeft: LITTLE_GOLD},
            {days: SLOW_DAYS, goldLeft: MORE_GOLD},
            {days: SLOW_DAYS, goldLeft: LITTLE_GOLD},
        ]);
    });

    test("an equal run ranks below the one already there", () => {
        const book = emptyShopRecordBook();
        addShopRecord(book, EASY, {days: FAST_DAYS, goldLeft: LITTLE_GOLD}, TABLE_SIZE);
        expect(addShopRecord(book, EASY, {days: FAST_DAYS, goldLeft: LITTLE_GOLD}, TABLE_SIZE)).toBe(SECOND_RANK);
    });

    test("keep each difficulty's table to the table size", () => {
        const book = emptyShopRecordBook();
        for (let run = 0; run < TABLE_SIZE; run++) addShopRecord(book, EASY, {days: SLOW_DAYS, goldLeft: run}, TABLE_SIZE);
        expect(addShopRecord(book, EASY, {days: SLOWER_DAYS, goldLeft: MORE_GOLD}, TABLE_SIZE)).toBe(NOT_RANKED);
        expect(addShopRecord(book, EASY, {days: FAST_DAYS, goldLeft: LITTLE_GOLD}, TABLE_SIZE)).toBe(FIRST_RANK);
        expect(recordTableOf(book, EASY).length).toBe(TABLE_SIZE);
        expect(recordTableOf(book, EASY)[THIRD_RANK]).toEqual({days: SLOW_DAYS, goldLeft: KEPT_LAST_GOLD});
        expect(recordTableOf(book, HARD)).toEqual([]);
    });

    test("read back what they write, sorted, and reject malformed entries", () => {
        const book = emptyShopRecordBook();
        addShopRecord(book, HARD, {days: SLOW_DAYS, goldLeft: LITTLE_GOLD}, TABLE_SIZE);
        addShopRecord(book, EASY, {days: FAST_DAYS, goldLeft: MORE_GOLD}, TABLE_SIZE);
        const data = JSON.parse(JSON.stringify(shopRecordBookData(book)));
        expect(shopRecordBookOf(data)).toEqual(book);
        expect(recordTableOf(shopRecordBookOf({[EASY]: [{days: SLOW_DAYS, goldLeft: LITTLE_GOLD}, {days: FAST_DAYS, goldLeft: LITTLE_GOLD}]})!, EASY)[FIRST_RANK].days).toBe(FAST_DAYS);
        expect(shopRecordBookOf({[EASY]: [{days: NO_DAYS, goldLeft: LITTLE_GOLD}]})).toBeUndefined();
        expect(shopRecordBookOf({[EASY]: [{days: FAST_DAYS}]})).toBeUndefined();
        expect(shopRecordBookOf([])).toBeUndefined();
    });
});
