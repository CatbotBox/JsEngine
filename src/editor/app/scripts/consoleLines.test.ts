import {describe, expect, test} from "@jsengine/engine/testing";
import {consoleTimeText} from "../../model/consoleLog";
import type {ConsoleRow} from "../../model/consoleLog";
import {ConsoleViewState} from "../../model/consoleViewState";
import type {StackLine} from "../../model/sourceMaps";
import {consoleListCopyText, consoleListLines, expandedStacks} from "./consoleLines";

const LOGGED_MS = 1_700_000_000_000;
const STACK = "Error: boom\n    at tick (worker.js:1:1)";
const MAPPED_FRAME = "    at tick (scripts/game.ts:3:1)";
const SINGLE = 1;
const REPEATED = 3;

function row(id: number, text: string, stack?: string, count: number = SINGLE): ConsoleRow {
    return {key: `entry:${id}`, level: "error", text, timeMs: LOGGED_MS, stack, blueprint: undefined, count};
}

function mappedLines(stack: string): StackLine[] {
    return stack.split("\n").map((text, index) => index === 0 ? {text} : {text: MAPPED_FRAME});
}

describe("console list lines (one list row per message line, plus stack lines while expanded)", () => {
    const rows = [row(1, "boom", STACK), row(2, "two\nlines")];

    test("an expanded row with a stack is followed by its stack lines as the mapper gives them; a row without one never expands", () => {
        const view = new ConsoleViewState();
        view.toggleExpanded("entry:1");
        view.toggleExpanded("entry:2");
        const lines = consoleListLines(rows, view, mappedLines);
        expect(lines.map(line => line.line.text)).toEqual(["boom", "Error: boom", MAPPED_FRAME, "two", "lines"]);
        expect(lines.map(line => line.expanded)).toEqual([true, true, true, false, false]);
        expect(expandedStacks(rows, view)).toEqual(new Set([STACK]));
    });

    test("the copy text of selected lines joins them in list order, the head with its time and repeat count", () => {
        const view = new ConsoleViewState();
        view.toggleExpanded("entry:1");
        const lines = consoleListLines([...rows, row(3, "again", undefined, REPEATED)], view, mappedLines);
        const time = consoleTimeText(LOGGED_MS);
        expect(consoleListCopyText(lines, [0, 2, 5, 9])).toBe(`${time} boom\n${MAPPED_FRAME}\n${time} again (x3)`);
        expect(consoleListCopyText(lines, [])).toBe("");
    });
});
