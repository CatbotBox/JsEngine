import {describe, expect, test} from "@jsengine/engine/testing";
import {consoleTimeText} from "../../model/consoleLog";
import type {ConsoleRow} from "../../model/consoleLog";
import {ConsoleViewState} from "../../model/consoleViewState";
import type {StackLine} from "../../model/sourceMaps";
import {consoleListCopyText, consoleListLines, expandedStacks, remappedLineIndices} from "./consoleLines";

const LOGGED_MS = 1_700_000_000_000;
const STACK = "Error: boom\n    at tick (worker.js:1:1)";
const MAPPED_FRAME = "    at tick (scripts/game.ts:3:1)";
const SINGLE = 1;

function row(id: number, text: string, stack?: string): ConsoleRow {
    return {key: `entry:${id}`, level: "error", text, timeMs: LOGGED_MS, stack, blueprint: undefined, count: SINGLE};
}

function mappedLines(stack: string): StackLine[] {
    return stack.split("\n").map((text, index) => index === 0 ? {text, bundleFrame: undefined} : {text: MAPPED_FRAME, bundleFrame: text});
}

describe("console list lines (one list row per message line, plus stack lines while expanded)", () => {
    const rows = [row(1, "boom", STACK), row(2, "two\nlines")];

    test("collapsed stacks add no lines; continuation lines of a message do", () => {
        const lines = consoleListLines(rows, new ConsoleViewState(), mappedLines);
        expect(lines.map(line => [line.row.key, line.line.kind, line.line.text, line.expanded])).toEqual([
            ["entry:1", "head", "boom", false],
            ["entry:2", "head", "two", false],
            ["entry:2", "message", "lines", false],
        ]);
        expect(expandedStacks(rows, new ConsoleViewState())).toEqual(new Set());
    });

    test("an expanded row with a stack is followed by its stack lines as the mapper gives them; a row without one never expands", () => {
        const view = new ConsoleViewState();
        view.toggleExpanded("entry:1");
        view.toggleExpanded("entry:2");
        const lines = consoleListLines(rows, view, mappedLines);
        expect(lines.map(line => line.line.text)).toEqual(["boom", "Error: boom", MAPPED_FRAME, "two", "lines"]);
        expect(lines.map(line => line.expanded)).toEqual([true, true, true, false, false]);
        expect(expandedStacks(rows, view)).toEqual(new Set([STACK]));
    });

    test("indices of lines that still exist follow them to their new place; lines that are gone are dropped", () => {
        const view = new ConsoleViewState();
        const before = consoleListLines(rows, view, mappedLines);
        view.toggleExpanded("entry:1");
        const after = consoleListLines(rows, view, mappedLines);
        expect(remappedLineIndices(before, after, [0, 2])).toEqual([0, 4]);
        expect(remappedLineIndices(after, before, [1, 3])).toEqual([1]);
        expect(remappedLineIndices(before, after, [-1])).toEqual([]);
    });

    test("the copy text of selected lines joins them in list order, the head with its time", () => {
        const view = new ConsoleViewState();
        view.toggleExpanded("entry:1");
        const lines = consoleListLines(rows, view, mappedLines);
        expect(consoleListCopyText(lines, [0, 2, 9])).toBe(`${consoleTimeText(LOGGED_MS)} boom\n${MAPPED_FRAME}`);
        expect(consoleListCopyText(lines, [])).toBe("");
    });
});
