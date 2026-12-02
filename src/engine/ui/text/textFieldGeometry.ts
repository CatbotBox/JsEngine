import {lineColumns} from "./textColumns";

export const CARET_COLUMNS = 1;
export const TEXT_FIELD_LINES = 1;

export function textFieldFitColumns(text: string, placeholder: string): number {
    return Math.max(lineColumns(text), lineColumns(placeholder)) + CARET_COLUMNS;
}

export function clampedFieldScroll(scroll: number, textColumns: number, visibleColumns: number): number {
    const maxScroll = textColumns + CARET_COLUMNS - Math.max(visibleColumns, CARET_COLUMNS);
    return Math.max(0, Math.min(scroll, maxScroll));
}

export function revealedFieldScroll(scroll: number, caretColumn: number, textColumns: number, visibleColumns: number): number {
    const visible = Math.max(visibleColumns, CARET_COLUMNS);
    const clamped = clampedFieldScroll(scroll, textColumns, visibleColumns);
    if (caretColumn < clamped) return caretColumn;
    if (caretColumn >= clamped + visible) return caretColumn - visible + CARET_COLUMNS;
    return clamped;
}
