import {World} from "../core";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {capturedConsole} from "../testing/consoleCapture";
import {describe, expect, test} from "../testing/harness";
import {FixedCalendarDate, todayText} from "./calendarDate";
import {insertRanked, NOT_RANKED} from "./rankedList";
import {saveDocumentText, savedDocument} from "./saveDocument";
import {SaveData} from "./saveData";
import {MemorySaveDataStore} from "./memorySaveDataStore";
import {SAVED_AMOUNT, SAVED_COUNT, SAVED_FLAG, SAVED_TEXT, savedAs, savedChoice, savedList, savedMap, savedOptional, savedOr, savedRecord, savedSet} from "./savedShapes";
import type {SavedIn} from "./savedShapes";

const LATEST_VERSION = 3;
const RUN = savedRecord({score: SAVED_COUNT, seconds: SAVED_AMOUNT, medal: savedChoice(["gold", "none"]), date: savedOptional(SAVED_TEXT)});
const BOOK = savedRecord({
    tables: savedMap(savedList(RUN)),
    unlocked: savedSet(SAVED_TEXT),
    seen: savedOr(SAVED_FLAG, () => false),
    steps: savedOr(savedAs(SAVED_TEXT, text => text.split(" ").map(Number), steps => steps.join(" ")), () => []),
});
const BOOKS = savedDocument("book", BOOK, noBook, LATEST_VERSION);

function noBook(): SavedIn<typeof BOOK> {
    return {tables: new Map(), unlocked: new Set(), seen: false, steps: []};
}

function savedBook(version: number, data: unknown): SaveData {
    return new SaveData(new MemorySaveDataStore(), new Map([[BOOKS.key, saveDocumentText(version, data)]]));
}

describe("saved shapes", () => {
    test("a document reads back what it wrote, with its sets, maps and converted fields", () => {
        const saveData = new SaveData(), book = {
            tables: new Map([["HARD", [{score: 12, seconds: 1.5, medal: "gold", date: "2026-12-01"}, {score: 3, seconds: 0, medal: "none", date: undefined}]]]),
            unlocked: new Set(["BULWARK"]), seen: true, steps: [4, 5],
        };
        saveData.save(BOOKS, book);
        expect(saveData.load(BOOKS)).toEqual(book);
    });

    test("an older save gets the defaults of the fields added since, and a newer one is refused", async () => {
        const data = {tables: {}, unlocked: ["BULWARK"]};
        expect(savedBook(LATEST_VERSION - 1, data).load(BOOKS)).toEqual({...noBook(), unlocked: new Set(["BULWARK"])});
        const {warnings} = await capturedConsole(async () => expect(savedBook(LATEST_VERSION + 1, data).load(BOOKS)).toEqual(noBook()));
        expect(warnings.length).toBe(1);
    });

    test("a value that doesn't fit refuses the document and is named", () => {
        const run = {score: 1, seconds: 2, medal: "none"}, misfits: readonly (readonly [data: unknown, message: string])[] = [
            [[], "data is not a record"],
            [{tables: {HARD: {}}, unlocked: []}, "data.tables.HARD is not a list"],
            [{tables: {HARD: [run, {...run, score: 1.5}]}, unlocked: []}, "data.tables.HARD[1].score is not a whole number from 0 up"],
            [{tables: {HARD: [{...run, seconds: -1}]}, unlocked: []}, "data.tables.HARD[0].seconds is not a number from 0 up"],
            [{tables: {HARD: [{...run, medal: "tin"}]}, unlocked: []}, "data.tables.HARD[0].medal is not one of gold, none"],
            [{tables: {}, unlocked: [1]}, "data.unlocked[0] is not a text"],
            [{tables: {}, unlocked: [], seen: null}, "data.seen is not true or false"],
        ];
        for (const [data, message] of misfits) expect(() => BOOK.read(data, "data")).toThrow(message);
    });
});

describe("insertRanked", () => {
    test("puts an entry behind its equals, keeps the best and says which place it took", () => {
        const scores: number[] = [], places = [5, 9, 5, 1, 7].map(score => insertRanked(scores, score, (first, second) => second - first, 3));
        expect([places, scores]).toEqual([[0, 0, 2, NOT_RANKED, 1], [9, 7, 5]]);
    });
});

describe("todayText", () => {
    test("is the local day, or the day a test fixes", () => {
        const world = new World({platform: new MemoryPlatform()});
        expect(/^\d{4}-\d{2}-\d{2}$/.test(todayText(world))).toBe(true);
        world.resources.insert(new FixedCalendarDate()).text = "2026-12-10";
        expect(todayText(world)).toBe("2026-12-10");
    });
});
