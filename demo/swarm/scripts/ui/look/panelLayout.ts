import type {World} from "@jsengine/engine/core";
import type {PanelLayout} from "../../../generated/resources";
import {drawsInCells} from "./uiSpace";
import type {UiSpace} from "./uiSpace";

const UNSCALED = 1;

export const Arrangement = {
    Row: "row",
    Stack: "column",
} as const;

export type Arrangement = typeof Arrangement[keyof typeof Arrangement];

export interface ArrangedLayout {
    readonly arrangement: Arrangement;
    readonly columns: number;
    readonly rows: number;
}

export function arrangedLayout(world: World, layout: PanelLayout, space: UiSpace): ArrangedLayout {
    const row = {arrangement: Arrangement.Row, columns: layout.rowColumns, rows: layout.rowRows};
    const stack = {arrangement: Arrangement.Stack, columns: layout.stackColumns, rows: layout.stackRows};
    if (drawsInCells(world)) return space.columns >= row.columns ? row : stack;
    const rowFit = Math.min(space.columns / row.columns, space.rows / row.rows), stackFit = Math.min(space.columns / stack.columns, space.rows / stack.rows);
    return rowFit >= UNSCALED || rowFit >= stackFit ? row : stack;
}
