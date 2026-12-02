import {TextEditing} from "../text/textEditing";
import type {UiTextFieldState} from "./uiTextFieldState";

export function fieldEditing(state: UiTextFieldState): TextEditing {
    return state.editing ??= new TextEditing();
}
