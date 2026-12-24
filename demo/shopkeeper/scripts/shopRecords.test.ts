import {describe, expect, test} from "@jsengine/engine/testing";
import {addShopRecord, emptyShopRecordBook, FIRST_RANK, recordTableOf} from "./shopRecords";

const EASY = "Easy";
const TABLE_SIZE = 3;
const SECOND_RANK = 1;
const FAST_DAYS = 5;
const SLOW_DAYS = 9;
const LITTLE_GOLD = 3;
const MORE_GOLD = 20;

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
});
