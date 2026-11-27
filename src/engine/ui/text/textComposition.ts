import {codeUnitOffsetAtColumn, columnsOfFirstCodePoints} from "./codePoints";
import {lineColumns} from "./textColumns";

export interface ComposingField {
    readonly caretColumn: number;
    readonly anchorColumn: number;
    readonly preedit: string;
    readonly preeditCaret: number;
}

export function isComposing(field: ComposingField): boolean {
    return field.preedit.length > 0;
}

export function composedText(text: string, field: ComposingField): string {
    const start = Math.min(field.caretColumn, field.anchorColumn), end = Math.max(field.caretColumn, field.anchorColumn);
    return text.slice(0, codeUnitOffsetAtColumn(text, start)) + field.preedit + text.slice(codeUnitOffsetAtColumn(text, end));
}

export function composedCaretColumn(field: ComposingField): number {
    return Math.min(field.caretColumn, field.anchorColumn) + columnsOfFirstCodePoints(field.preedit, field.preeditCaret);
}

export function composedColumns(textColumns: number, field: ComposingField): number {
    return textColumns - Math.abs(field.caretColumn - field.anchorColumn) + lineColumns(field.preedit);
}
