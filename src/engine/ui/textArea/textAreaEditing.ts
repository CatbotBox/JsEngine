import {COLLAPSE_SELECTION, EXTEND_SELECTION} from "../text/textEditing";
import type {UiTextFieldState} from "../textField/uiTextFieldState";
import {MultiLineTextEditing} from "./multiLineTextEditing";

export function installMultiLineEditing(state: UiTextFieldState): boolean {
    const previous = state.editing;
    if (previous instanceof MultiLineTextEditing) return false;
    const editing = new MultiLineTextEditing();
    if (previous !== undefined) {
        editing.reset(previous.text);
        editing.maxLength = previous.maxLength;
        editing.placeCaretAt(previous.anchor, COLLAPSE_SELECTION);
        editing.placeCaretAt(previous.caret, EXTEND_SELECTION);
    }
    state.editing = editing;
    return true;
}
