import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorConsoleLevel} from "../editorProtocol";
import {collapseConsoleEntries, ConsoleLog, consoleRows} from "./consoleLog";
import type {ConsoleFilter, ConsoleRow} from "./consoleLog";

const COLLAPSED = true;

function shownLevels(...levels: EditorConsoleLevel[]): Set<EditorConsoleLevel> {
    return new Set(levels);
}

function summary(rows: readonly ConsoleRow[]): string[] {
    return rows.map(row => `${row.level} ${row.text} x${row.count} @${row.timeMs}`);
}

describe("console log", () => {
    test("past the cap the oldest entries are dropped and uncounted", () => {
        const log = new ConsoleLog(3);
        log.add("error", "a", 1);
        log.add("log", "b", 2);
        log.add("log", "c", 3);
        const appended = log.add("info", "d", 4);
        expect(appended.dropped.map(entry => entry.text)).toEqual(["a"]);
        expect(log.entries.map(entry => entry.text)).toEqual(["b", "c", "d"]);
        expect(log.levelCounts.error).toBe(0);
        expect(log.entries[2].id).toBeGreaterThan(log.entries[1].id);
    });

    test("collapsing groups identical level and text in first-seen order with the latest time, stack and blueprint node", () => {
        const log = new ConsoleLog();
        const failing = {graph: "Mover", path: "blueprints/mover.blueprint.json", nodeId: "advance"};
        log.add("log", "tick", 1);
        log.add("warn", "slow", 2, "first", {...failing, nodeId: "record"});
        log.add("log", "tick", 3);
        log.add("warn", "tick", 4);
        log.add("warn", "slow", 5, "second", failing);
        const rows = collapseConsoleEntries(log.entries);
        expect(summary(rows)).toEqual(["log tick x2 @3", "warn slow x2 @5", "warn tick x1 @4"]);
        expect([rows[1].stack, rows[1].blueprint]).toEqual(["second", failing]);
        expect(new Set(rows.map(row => row.key)).size).toBe(rows.length);
    });

    test("live appends update collapsed counts through search, level filters and the capacity drop", () => {
        const log = new ConsoleLog(3);
        const filter: ConsoleFilter = {levels: shownLevels("log", "warn"), search: "tick"};
        log.add("log", "tick", 1);
        log.add("info", "tick", 2);
        log.add("log", "other", 3);
        expect(summary(consoleRows(log.entries, filter, COLLAPSED))).toEqual(["log tick x1 @1"]);
        const groupKey = consoleRows(log.entries, filter, COLLAPSED)[0].key;
        log.add("log", "tick", 4);
        expect(summary(consoleRows(log.entries, filter, COLLAPSED))).toEqual(["log tick x1 @4"]);
        log.add("warn", "tick", 5);
        log.add("log", "tick", 6);
        const rows = consoleRows(log.entries, filter, COLLAPSED);
        expect(summary(rows)).toEqual(["log tick x2 @6", "warn tick x1 @5"]);
        expect(rows[0].key).toBe(groupKey);
        log.add("error", "x", 7);
        log.add("error", "y", 8);
        log.add("error", "z", 9);
        expect(consoleRows(log.entries, filter, COLLAPSED)).toEqual([]);
    });
});
