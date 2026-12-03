import {describe, expect, test} from "../../testing/harness";
import {placeDock} from "./dockGeometry";
import {dockSplit, dockStack} from "./dockLayout";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {sameNumbers, splitLengths, splitMinimums, splitShares, splitterIndexAt} from "./uiSplitLengths";

describe("split lengths", () => {
    test("shares are used when there is one share per child, none negative and one positive, else every child gets an even share", () => {
        expect(splitShares([2, 1], 2)).toEqual([2, 1]);
        expect(splitShares([2, 1], 3)).toEqual([1 / 3, 1 / 3, 1 / 3]);
        expect(splitShares([1, 0], 2)).toEqual([1, 0]);
        expect(splitShares([0, 0], 2)).toEqual([0.5, 0.5]);
        expect(splitShares([1, -1], 2)).toEqual([0.5, 0.5]);
        expect(splitShares([], 0)).toEqual([]);
    });

    test("minimums default to none and ignore unusable values", () => {
        expect(splitMinimums([5, -1, Number.NaN], 4)).toEqual([5, 0, 0, 0]);
    });

    test("lengths are whole and add up with the splitters to the inner length, like a placed dock's stacks", () => {
        const lengths = splitLengths([0.2, 0.4, 0.4], [0, 0, 0], 100, 1);
        expect(lengths).toEqual([20, 39, 39]);
        const placement = placeDock(dockSplit("split-1", "row", [dockStack("stack-2", ["a"]), dockStack("stack-3", ["b"]), dockStack("stack-4", ["c"])], [0.2, 0.4, 0.4]), {left: 0, top: 0, width: 100, height: 10}, () => ({width: 0, height: 0}), 1);
        expect(["stack-2", "stack-3", "stack-4"].map(id => placement.stacks.get(id)!.width)).toEqual(lengths);
        expect(splitLengths([], [], 100, 1)).toEqual([]);
    });

    test("with splitters a fraction of a unit thick, the last child takes what rounding left, so the children and splitters fill the inner length exactly", () => {
        const inner = 176.25, thickness = 0.5625, shares = [0.2, 0.4, 0.4];
        const lengths = splitLengths(shares, [0, 0, 0], inner, thickness);
        expect(lengths.slice(0, -1).every(Number.isInteger)).toBe(true);
        expect(lengths.reduce((total, length) => total + length, 0) + thickness * (shares.length - 1)).toBe(inner);
    });

    test("a position in the gap between two children names the splitter before the later child", () => {
        const spans = [{start: 0, end: 20}, {start: 21, end: 40}, {start: 41, end: 60}];
        expect([splitterIndexAt(20.5, spans), splitterIndexAt(40, spans), splitterIndexAt(10, spans), splitterIndexAt(60, spans)]).toEqual([0, 1, NO_ROW_INDEX, NO_ROW_INDEX]);
    });

    test("number lists compare by length and value", () => {
        expect([sameNumbers([1, 2], [1, 2]), sameNumbers([1, 2], [1]), sameNumbers([1, 2], [1, 3])]).toEqual([true, false, false]);
    });
});
