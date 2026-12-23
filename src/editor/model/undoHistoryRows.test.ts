import {describe, expect, test} from "../../engine/testing/harness";
import {currentHistoryDepth, INITIAL_STATE_LABEL, undoHistoryRows} from "./undoHistoryRows";

const MOVE = "Move";
const RENAME = "Rename";
const CREATE = "Create Entity";

describe("undo history rows", () => {
    test("list the initial state, the done steps oldest first and the undone steps next first", () => {
        const history = {doneOldestFirst: [MOVE, RENAME], undoneNextFirst: [CREATE]};
        const rows = undoHistoryRows(history);
        expect(rows.map(row => [row.label, row.state])).toEqual([[INITIAL_STATE_LABEL, "done"], [MOVE, "done"], [RENAME, "current"], [CREATE, "undone"]]);
        expect(currentHistoryDepth(history)).toBe(2);
    });

    test("an empty history is the current initial state", () => {
        expect(undoHistoryRows({doneOldestFirst: [], undoneNextFirst: []}).map(row => row.state)).toEqual(["current"]);
    });
});
