import {HALF} from "@jsengine/engine/math";
import type {ReaderMetrics} from "../look/readerMetrics";

export type ShellKind = "wide" | "tablet" | "phone";
export type SideMenu = "shown" | "hidden";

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

export interface TextArea {
    readonly left: number;
    readonly columns: number;
}

export interface ShellLayout {
    readonly kind: ShellKind;
    readonly sideMenu: SideMenu;
    readonly size: ShellSize;
    readonly bar: ShellArea | undefined;
    readonly menu: ShellArea;
    readonly page: ShellArea;
    readonly search: ShellArea;
    readonly notice: ShellArea;
    readonly text: TextArea;
    readonly opening: TextArea;
}

export const SCROLLBAR_COLUMNS = 1;
const NOTICE_ROWS = 1;
const TOP = 0;
const LEFT = 0;
const SIDES = 2;

function clamped(value: number, least: number, most: number): number {
    return Math.max(least, Math.min(value, most));
}

function kindOf({columns, rows}: ShellSize, metrics: ReaderMetrics): ShellKind {
    const besideMenu = metrics.leastTextColumns + SIDES * metrics.marginColumns;
    if (columns < besideMenu) return "phone";
    return columns >= metrics.menuColumns + besideMenu && rows >= metrics.leastWideRows ? "wide" : "tablet";
}

function marginOf(kind: ShellKind, sideMenu: SideMenu, {narrowMarginColumns, marginColumns, menuShowColumns}: ReaderMetrics): number {
    if (kind === "phone") return narrowMarginColumns;
    return kind === "wide" && sideMenu === "hidden" ? menuShowColumns : marginColumns;
}

function centred(room: number, columns: number): TextArea {
    return {left: Math.floor((room - columns) * HALF), columns};
}

export function shellLayoutOf(size: ShellSize, metrics: ReaderMetrics, sideMenu: SideMenu): ShellLayout {
    const kind = kindOf(size, metrics), {columns, rows} = size, isWide = kind === "wide";
    const barRows = isWide ? 0 : metrics.barRows, pageLeft = isWide && sideMenu === "shown" ? metrics.menuColumns : LEFT;
    const pageColumns = columns - pageLeft, margin = marginOf(kind, sideMenu, metrics);
    const room = Math.floor(pageColumns - SIDES * margin - (kind === "phone" ? 0 : SCROLLBAR_COLUMNS));
    const searchColumns = Math.min(metrics.searchColumns, columns), isFullSearch = searchColumns === columns;
    const drawerColumns = columns < SIDES * metrics.drawerColumns ? columns : metrics.drawerColumns;
    return {
        kind,
        sideMenu,
        size,
        bar: isWide ? undefined : {x: LEFT, y: TOP, width: columns, height: barRows},
        menu: {x: LEFT, y: TOP, width: isWide ? metrics.menuColumns : drawerColumns, height: rows},
        page: {x: pageLeft, y: barRows, width: pageColumns, height: Math.max(1, rows - barRows)},
        search: {
            x: Math.floor((columns - searchColumns) * HALF),
            y: isFullSearch ? TOP : metrics.topRows,
            width: searchColumns,
            height: isFullSearch ? rows : Math.max(1, rows - SIDES * metrics.topRows),
        },
        notice: {x: LEFT, y: rows - NOTICE_ROWS, width: columns, height: NOTICE_ROWS},
        text: centred(pageColumns, clamped(room, 1, metrics.mostTextColumns)),
        opening: centred(pageColumns, clamped(room, 1, metrics.mostOpeningColumns)),
    };
}

export function sameSize(a: ShellSize, b: ShellSize): boolean {
    return a.columns === b.columns && a.rows === b.rows;
}
