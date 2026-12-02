import {describe, expect, test} from "../../testing/harness";
import {DEFAULT_LIST_ROW_HEIGHT_UNITS} from "./uiList";
import {firstPooledRow, listOverscanRowsOf, listRowCountOf, listRowHeightOf, pageRowsOf, pooledRowCount, pooledRowIndex, viewportRowCapacity} from "./uiListRows";

const OVERSCAN = 2;
const ROW_COUNT = 100;
const POOLED = 10;

function indicesHeld(first: number, pooled: number): number[] {
    const held: number[] = [];
    for (let slot = 0; slot < pooled; slot++) held.push(pooledRowIndex(slot, first, pooled));
    return held;
}

describe("list row window", () => {
    test("the pool covers the shown rows, one partly shown row and the overscan on both sides, never more rows than the list has", () => {
        expect(pooledRowCount(ROW_COUNT, 1, 5, OVERSCAN)).toBe(5 + 1 + 2 * OVERSCAN);
        expect(pooledRowCount(ROW_COUNT, 2, 5, OVERSCAN)).toBe(3 + 1 + 2 * OVERSCAN);
        expect(pooledRowCount(3, 1, 5, OVERSCAN)).toBe(3);
        expect(pooledRowCount(ROW_COUNT, 1, 0, 0)).toBe(1);
        expect([viewportRowCapacity(1, 5, OVERSCAN), viewportRowCapacity(2, 5, OVERSCAN)]).toEqual([5 + 1 + 2 * OVERSCAN, 3 + 1 + 2 * OVERSCAN]);
    });

    test("the window starts the overscan above the first shown row and stops where the last pooled row is the last row", () => {
        expect([firstPooledRow(0, 1, OVERSCAN, ROW_COUNT, POOLED), firstPooledRow(50, 1, OVERSCAN, ROW_COUNT, POOLED), firstPooledRow(50.5, 1, OVERSCAN, ROW_COUNT, POOLED)]).toEqual([0, 48, 48]);
        expect([firstPooledRow(95, 1, OVERSCAN, ROW_COUNT, POOLED), firstPooledRow(5000, 1, OVERSCAN, ROW_COUNT, POOLED), firstPooledRow(40, 2, OVERSCAN, ROW_COUNT, POOLED)]).toEqual([90, 90, 18]);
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
