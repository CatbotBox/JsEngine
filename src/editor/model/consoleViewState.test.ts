import {describe, expect, test} from "../../engine/testing/harness";
import {ConsoleLog} from "./consoleLog";
import {ConsoleViewState, followsNewestEntry} from "./consoleViewState";

const SLACK = 8;
const VIEWPORT = 100;
const CONTENT = 500;

function filledLog(): ConsoleLog {
    const log = new ConsoleLog();
    log.add("log", "Loaded scene", 1);
    log.add("warn", "scene missing camera", 2);
    log.add("warn", "scene missing camera", 3);
    log.add("error", "shader failed", 4, "Error: shader failed\n    at compile (worker.js:1:1)");
    return log;
}

describe("console view state (the filters both editors' Console panels share)", () => {
    test("every level shows at first; toggling a level hides and shows its rows and counts as a filter change", () => {
        const log = filledLog();
        const view = new ConsoleViewState();
        expect(view.rows(log.entries).map(row => row.text)).toEqual(["Loaded scene", "scene missing camera", "scene missing camera", "shader failed"]);
        view.toggleLevel("warn");
        expect([view.shows("warn"), view.filterChanges]).toEqual([false, 1]);
        expect(view.rows(log.entries).map(row => row.level)).toEqual(["log", "error"]);
        view.toggleLevel("warn");
        expect(view.rows(log.entries).length).toBe(4);
    });

    test("search matches message text case-insensitively and narrows the level counts; an unchanged search is no change", () => {
        const log = filledLog();
        const view = new ConsoleViewState();
        expect(view.counts(log)).toBe(log.levelCounts);
        expect(view.setSearch("SCENE")).toBe(true);
        expect(view.setSearch("SCENE")).toBe(false);
        expect(view.filterChanges).toBe(1);
        expect(view.rows(log.entries).map(row => row.text)).toEqual(["Loaded scene", "scene missing camera", "scene missing camera"]);
        expect(view.counts(log)).toEqual({log: 1, info: 0, warn: 2, error: 0, debug: 0});
    });

    test("Collapse groups identical messages of a level into one row with a count, keeping the newest time and stack", () => {
        const view = new ConsoleViewState();
        view.toggleCollapsed();
        expect(view.collapsed).toBe(true);
        expect(view.rows(filledLog().entries).map(row => `${row.level} ${row.text} x${row.count} @${row.timeMs}`)).toEqual([
            "log Loaded scene x1 @1",
            "warn scene missing camera x2 @3",
            "error shader failed x1 @4",
        ]);
    });

    test("expanded rows are remembered by key, counted as expansion changes, and forgotten once no longer shown", () => {
        const view = new ConsoleViewState();
        view.toggleExpanded("entry:4");
        view.toggleExpanded("entry:9");
        expect([view.isExpanded("entry:4"), view.expansionChanges, view.filterChanges]).toEqual([true, 2, 0]);
        view.forgetExpandedExcept(new Set(["entry:4"]));
        expect([view.isExpanded("entry:4"), view.isExpanded("entry:9")]).toEqual([true, false]);
        view.toggleExpanded("entry:4");
        expect(view.isExpanded("entry:4")).toBe(false);
    });

    test("the newest entry is followed while the view is within the slack of the end of its content", () => {
        expect(followsNewestEntry(CONTENT - VIEWPORT, CONTENT, VIEWPORT, SLACK)).toBe(true);
        expect(followsNewestEntry(CONTENT - VIEWPORT - SLACK, CONTENT, VIEWPORT, SLACK)).toBe(true);
        expect(followsNewestEntry(CONTENT - VIEWPORT - SLACK - 1, CONTENT, VIEWPORT, SLACK)).toBe(false);
        expect(followsNewestEntry(0, 0, VIEWPORT, SLACK)).toBe(true);
    });
});
