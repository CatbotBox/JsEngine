import {codeUnitOffsetAtIndex} from "./codePoints";

export interface ComposingField {
    readonly caretIndex: number;
    readonly anchorIndex: number;
    readonly preedit: string;
    readonly preeditCaret: number;
}

export function isComposing(field: ComposingField): boolean {
    return field.preedit.length > 0;
}

export function composedText(text: string, field: ComposingField): string {
    const start = Math.min(field.caretIndex, field.anchorIndex), end = Math.max(field.caretIndex, field.anchorIndex);
    return text.slice(0, codeUnitOffsetAtIndex(text, start)) + field.preedit + text.slice(codeUnitOffsetAtIndex(text, end));
}

export function composedCaretIndex(field: ComposingField): number {
    return Math.min(field.caretIndex, field.anchorIndex) + field.preeditCaret;
}
