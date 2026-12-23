import {describe, expect, test} from "../../engine/testing/harness";
import {ConsoleViewState, followsNewestEntry} from "./consoleViewState";

const SLACK = 8;
const VIEWPORT = 100;
const CONTENT = 500;

describe("console view state (the Console panel's filters)", () => {
    test("toggling a level, Collapse and a new search count as filter changes, the same search again does not", () => {
        const view = new ConsoleViewState();
        view.toggleLevel("warn");
        view.toggleCollapsed();
        expect([view.setSearch("scene"), view.setSearch("scene"), view.filterChanges]).toEqual([true, false, 3]);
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
