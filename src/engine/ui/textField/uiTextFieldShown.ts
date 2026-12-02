import {lineColumns} from "../text/textColumns";
import {composedCaretColumn, composedColumns, composedText, isComposing} from "../text/textComposition";
import type {UiTextFieldState} from "./uiTextFieldState";

export type ShownFieldState = Readonly<Pick<UiTextFieldState, "caretColumn" | "anchorColumn" | "scrollColumns" | "syncedText" | "preedit" | "preeditCaret">>;

export function showsComposition(text: string, state: ShownFieldState): boolean {
    return state.syncedText === text && isComposing(state);
}

export function shownFieldText(text: string, state: ShownFieldState): string {
    return showsComposition(text, state) ? composedText(text, state) : text;
}

export function shownFieldColumns(text: string, state: ShownFieldState): number {
    const columns = lineColumns(text);
    return showsComposition(text, state) ? composedColumns(columns, state) : columns;
}

export function shownCaretColumn(text: string, state: ShownFieldState): number {
    if (state.syncedText !== text) return lineColumns(text);
    return isComposing(state) ? composedCaretColumn(state) : state.caretColumn;
}
