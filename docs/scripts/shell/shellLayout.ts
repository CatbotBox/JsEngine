import {HALF} from "@jsengine/engine/math";
import type {ReaderMetrics} from "../look/readerMetrics";

export type ShellKind = "wide" | "tablet" | "phone";

export interface ShellArea {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface ShellSize {
    readonly columns: number;
    readonly rows: number;
}

export interface ShellLayout {
    readonly kind: ShellKind;
    readonly size: ShellSize;
    readonly bar: ShellArea | undefined;
    readonly menu: ShellArea;
    readonly page: ShellArea;
    readonly stage: ShellArea | undefined;
    readonly search: ShellArea;
    readonly notice: ShellArea;
    readonly text: {readonly left: number, readonly columns: number};
}

const SCROLLBAR_COLUMNS = 1;
const NOTICE_ROWS = 1;
const TOP = 0;
const LEFT = 0;
const SIDES = 2;

function clamped(value: number, least: number, most: number): number {
    return Math.max(least, Math.min(value, most));
}

function kindOf({columns}: ShellSize, metrics: ReaderMetrics): ShellKind {
    const besideText = metrics.leastTextColumns + SIDES * metrics.marginColumns + metrics.leastStageColumns;
    if (columns >= metrics.menuColumns + besideText) return "wide";
    return columns >= besideText ? "tablet" : "phone";
}

export function shellLayoutOf(size: ShellSize, metrics: ReaderMetrics, hasStage: boolean): ShellLayout {
    const kind = kindOf(size, metrics), {columns, rows} = size;
    const barRows = kind === "wide" ? 0 : metrics.barRows;
    const pageLeft = kind === "wide" ? metrics.menuColumns : LEFT;
    const available = columns - pageLeft, bodyRows = Math.max(1, rows - barRows);
    const margin = kind === "phone" ? metrics.narrowMarginColumns : metrics.marginColumns;
    const stageColumns = hasStage && kind !== "phone"
        ? clamped(Math.floor(available - metrics.mostTextColumns - SIDES * margin), metrics.leastStageColumns, metrics.mostStageColumns)
        : 0;
    const pageColumns = available - stageColumns;
    const reserved = kind === "phone" ? SIDES * margin : SIDES * margin + SCROLLBAR_COLUMNS;
    const textColumns = Math.floor(clamped(pageColumns - reserved, 1, metrics.mostTextColumns));
    const searchColumns = Math.min(metrics.searchColumns, columns), isFullSearch = searchColumns === columns;
    const drawerColumns = columns < SIDES * metrics.drawerColumns ? columns : metrics.drawerColumns;
    return {
        kind,
        size,
        bar: kind === "wide" ? undefined : {x: LEFT, y: TOP, width: columns, height: barRows},
        menu: {x: LEFT, y: TOP, width: kind === "wide" ? metrics.menuColumns : drawerColumns, height: rows},
        page: {x: pageLeft, y: barRows, width: pageColumns, height: bodyRows},
        stage: stageColumns === 0 ? undefined : {x: pageLeft + pageColumns, y: barRows, width: stageColumns, height: bodyRows},
        search: {
            x: Math.floor((columns - searchColumns) * HALF),
            y: isFullSearch ? TOP : metrics.topRows,
            width: searchColumns,
            height: isFullSearch ? rows : Math.max(1, rows - SIDES * metrics.topRows),
        },
        notice: {x: LEFT, y: rows - NOTICE_ROWS, width: columns, height: NOTICE_ROWS},
        text: {left: Math.max(margin, Math.floor((pageColumns - textColumns) * HALF)), columns: textColumns},
    };
}

export function sameSize(a: ShellSize, b: ShellSize): boolean {
    return a.columns === b.columns && a.rows === b.rows;
}
