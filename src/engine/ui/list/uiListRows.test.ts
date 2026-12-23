import {describe, expect, test} from "../../testing/harness";
import {DEFAULT_LIST_ROW_HEIGHT_UNITS} from "./uiList";
import {listOverscanRowsOf, listRowCountOf, listRowHeightOf, pageRowsOf, PARTLY_SHOWN_ROWS, pooledRowCount, pooledRowIndex} from "./uiListRows";

const POOLED = 10;

function indicesHeld(first: number, pooled: number): number[] {
    const held: number[] = [];
    for (let slot = 0; slot < pooled; slot++) held.push(pooledRowIndex(slot, first, pooled));
    return held;
}

describe("list row window", () => {
    test("a list shorter than its viewport pools no more rows than it has", () => {
        expect([pooledRowCount(3, 1, 5, 2), pooledRowCount(100, 1, 5, 2)]).toEqual([3, 5 + PARTLY_SHOWN_ROWS + 2 * 2]);
    });

    test("each slot keeps its row while the window slides, so a one-row scroll moves exactly one slot", () => {
        expect(indicesHeld(0, 4)).toEqual([0, 1, 2, 3]);
        expect(indicesHeld(1, 4)).toEqual([4, 1, 2, 3]);
        expect(indicesHeld(6, 4)).toEqual([8, 9, 6, 7]);
        expect([...indicesHeld(37, POOLED)].sort((a, b) => a - b)).toEqual([37, 38, 39, 40, 41, 42, 43, 44, 45, 46]);
    });

    test("counts and heights from the component are sanitised, and a page is the whole rows that fit, at least one", () => {
        expect([listRowCountOf({rowCount: -3}), listRowCountOf({rowCount: 4.7}), listRowCountOf({rowCount: Number.NaN})]).toEqual([0, 4, 0]);
        expect([listRowHeightOf({rowHeight: 0}), listRowHeightOf({rowHeight: Number.POSITIVE_INFINITY}), listRowHeightOf({rowHeight: 1.5})]).toEqual([DEFAULT_LIST_ROW_HEIGHT_UNITS, DEFAULT_LIST_ROW_HEIGHT_UNITS, 1.5]);
        expect([listOverscanRowsOf({overscanRows: -1}), pageRowsOf(5, 1), pageRowsOf(5, 2), pageRowsOf(0, 1)]).toEqual([0, 5, 2, 1]);
    });
});
