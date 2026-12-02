import {TextColor} from "../../rendering/textColor";
import {codeUnitLength} from "../text/codePoints";
import {glyphColumnsOf, lineColumns, wholeColumnsIn} from "../text/textColumns";
import {clampedFieldScroll} from "../text/textFieldGeometry";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiDrawList} from "../node/uiDrawList";
import {NO_UI_STATE, UI_STATE_FOCUSED} from "../node/uiState";
import type {UiTextField} from "./uiTextField";
import {shownCaretColumn, shownFieldText, showsComposition} from "./uiTextFieldShown";
import type {ShownFieldState} from "./uiTextFieldShown";

export type DrawnFieldState = ShownFieldState;

const NO_SCROLL = 0;
const SELECTION_HEIGHT_UNITS = 1;

function emitVisibleRun(list: UiDrawList, text: string, scroll: number, content: UiContentBox, visibleColumns: number, color: TextColor): void {
    let column = 0, opened = false;
    for (let i = 0; i < text.length;) {
        const codePoint = text.codePointAt(i)!;
        const columns = glyphColumnsOf(codePoint);
        i += codeUnitLength(codePoint);
        if (column >= scroll && column + columns - scroll <= visibleColumns) {
            if (!opened) list.beginText(content.left + column - scroll, content.top, color);
            opened = true;
            list.addGlyph(codePoint, columns);
        }
        column += columns;
        if (column - scroll >= visibleColumns) return;
    }
}

function emitSelection(list: UiDrawList, field: Readonly<UiTextField>, state: DrawnFieldState, scroll: number, content: UiContentBox, visibleColumns: number): void {
    const start = Math.max(Math.min(state.anchorColumn, state.caretColumn) - scroll, 0);
    const end = Math.min(Math.max(state.anchorColumn, state.caretColumn) - scroll, visibleColumns);
    if (end <= start || TextColor.isDefault(field.selectionBackground)) return;
    list.fillRect(content.left + start, content.top, end - start, SELECTION_HEIGHT_UNITS, field.selectionBackground);
}

export function emitTextField(list: UiDrawList, field: Readonly<UiTextField>, state: DrawnFieldState, stateBits: number, content: UiContentBox): void {
    const text = field.text;
    const composing = showsComposition(text, state);
    const shown = shownFieldText(text, state);
    const visibleColumns = wholeColumnsIn(content.width);
    const synced = state.syncedText === text;
    const focused = (stateBits & UI_STATE_FOCUSED) !== NO_UI_STATE;
    const scroll = clampedFieldScroll(state.scrollColumns, lineColumns(shown), visibleColumns);
    if (focused && synced && !composing) emitSelection(list, field, state, scroll, content, visibleColumns);
    if (shown.length > 0) emitVisibleRun(list, shown, scroll, content, visibleColumns, field.foreground);
    else emitVisibleRun(list, field.placeholder, NO_SCROLL, content, visibleColumns, field.placeholderColor);
    if (!focused) return;
    const caret = shownCaretColumn(text, state) - scroll;
    if (caret >= 0 && caret < visibleColumns) list.caret(content.left + caret, content.top, field.caretColor);
}
