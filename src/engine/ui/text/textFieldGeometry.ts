import {lineColumns} from "./textColumns";

export const CARET_COLUMNS = 1;
export const TEXT_FIELD_LINES = 1;

export function textFieldFitColumns(text: string, placeholder: string): number {
    return Math.max(lineColumns(text), lineColumns(placeholder)) + CARET_COLUMNS;
}

export function clampedFieldScroll(scroll: number, textUnits: number, visibleUnits: number, caretUnits: number): number {
    const maxScroll = textUnits + caretUnits - Math.max(visibleUnits, caretUnits);
    return Math.max(0, Math.min(scroll, maxScroll));
}

export function revealedFieldScroll(scroll: number, caretX: number, textUnits: number, visibleUnits: number, caretUnits: number): number {
    const visible = Math.max(visibleUnits, caretUnits);
    const clamped = clampedFieldScroll(scroll, textUnits, visibleUnits, caretUnits);
    if (caretX < clamped) return caretX;
    if (caretX + caretUnits > clamped + visible) return caretX + caretUnits - visible;
    return clamped;
}
