import {describe, expect, test} from "../../engine/testing/harness";
import {currentHistoryDepth, INITIAL_STATE_LABEL, undoHistoryRows} from "./undoHistoryRows";

const MOVE = "Move";
const RENAME = "Rename";
const CREATE = "Create Entity";

describe("undo history rows", () => {
    test("list the initial state, the done steps oldest first and the undone steps next first", () => {
        const history = {doneOldestFirst: [MOVE, RENAME], undoneNextFirst: [CREATE]};
        const rows = undoHistoryRows(history);
        expect(rows.map(row => [row.depth, row.label, row.state])).toEqual([[0, INITIAL_STATE_LABEL, "done"], [1, MOVE, "done"], [2, RENAME, "current"], [3, CREATE, "undone"]]);
        expect(currentHistoryDepth(history)).toBe(2);
    });

    test("an empty history is the current initial state, and each state has its own hint", () => {
        expect(undoHistoryRows({doneOldestFirst: [], undoneNextFirst: []}).map(row => row.state)).toEqual(["current"]);
        const titles = new Set(undoHistoryRows({doneOldestFirst: [MOVE], undoneNextFirst: [RENAME]}).map(row => row.title));
        expect(titles.size).toBe(3);
    });
});
