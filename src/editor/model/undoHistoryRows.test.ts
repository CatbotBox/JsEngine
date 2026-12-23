import {describe, expect, test} from "../../engine/testing/harness";
import {undoHistoryRows} from "./undoHistoryRows";

describe("undo history rows", () => {
    test("an empty history is the current initial state", () => {
        expect(undoHistoryRows({doneOldestFirst: [], undoneNextFirst: []}).map(row => row.state)).toEqual(["current"]);
    });
});
