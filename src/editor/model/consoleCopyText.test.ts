import {describe, expect, test} from "../../engine/testing/harness";
import {consoleCopyText, consoleLineCopyText, consoleRepeatText, consoleRowLines} from "./consoleCopyText";
import {consoleTimeText} from "./consoleLog";
import type {ConsoleRow} from "./consoleLog";

const LOGGED_MS = 1_700_000_000_000;
const TIME = consoleTimeText(LOGGED_MS);
const SINGLE = 1;
const REPEATED = 3;

function row(text: string, count: number = SINGLE, stack?: string): ConsoleRow {
    return {key: "entry:1", level: "warn", text, timeMs: LOGGED_MS, stack, blueprint: undefined, count};
}

describe("console copy text", () => {
    test("a row's lines are its message lines, then the stack lines it shows", () => {
        const stackLines = [{text: "Error: boom", bundleFrame: undefined}, {text: "    at tick (scripts/game.ts:3:1)", bundleFrame: "    at tick (worker.js:1:1)"}];
        expect(consoleRowLines(row("first\nsecond"), stackLines)).toEqual([
            {kind: "head", text: "first"},
            {kind: "message", text: "second"},
            {kind: "stack", text: "Error: boom"},
            {kind: "stack", text: "    at tick (scripts/game.ts:3:1)"},
        ]);
        expect(consoleRowLines(row("only"), undefined)).toEqual([{kind: "head", text: "only"}]);
    });

    test("the head line copies with its time and, when collapsed, its repeat count; other lines copy as shown", () => {
        expect(consoleLineCopyText(row("careful"), {kind: "head", text: "careful"})).toBe(`${TIME} careful`);
        expect(consoleLineCopyText(row("careful", REPEATED), {kind: "head", text: "careful"})).toBe(`${TIME} careful (x3)`);
        expect(consoleLineCopyText(row("a\nb"), {kind: "message", text: "b"})).toBe("b");
        expect(consoleCopyText([`${TIME} careful`, "b"])).toBe(`${TIME} careful\nb`);
    });

    test("the repeat badge is empty for a single occurrence", () => {
        expect([consoleRepeatText(SINGLE), consoleRepeatText(REPEATED)]).toEqual(["", "3"]);
    });
});
