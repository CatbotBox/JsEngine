import {TextColor} from "../../rendering/textColor";
import {storeCodePoints} from "../text/codePoints";
import {glyphOffsets, offsetsWidth} from "../text/glyphOffsets";
import {wholeColumnsIn} from "../text/textColumns";
import {clampedFieldScroll} from "../text/textFieldGeometry";
import type {UiTextMetrics} from "../text/textMetrics";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiDrawList} from "../node/uiDrawList";
import {NO_UI_STATE, UI_STATE_FOCUSED} from "../node/uiState";
import type {UiTextField} from "./uiTextField";
import {shownCaretIndex, showsComposition, storeShownOffsets} from "./uiTextFieldShown";
import type {ShownFieldState} from "./uiTextFieldShown";

export type DrawnFieldState = ShownFieldState;

const NO_SCROLL = 0;
const SELECTION_HEIGHT_UNITS = 1;

const runCodePoints: number[] = [];
const runOffsets: number[] = [];

function emitVisibleRun(list: UiDrawList, codePoints: readonly number[], offsets: readonly number[], scroll: number, content: UiContentBox, visibleUnits: number, color: TextColor): void {
    let opened = false;
    for (let i = 0; i < codePoints.length; i++) {
        const start = offsets[i] - scroll, end = offsets[i + 1] - scroll;
        if (start >= visibleUnits) return;
        if (end <= 0) continue;
        if (!opened) list.beginText(content.left + start, content.top, color);
        opened = true;
        list.addGlyph(codePoints[i], end - start);
    }
}

function emitSelection(list: UiDrawList, field: Readonly<UiTextField>, anchorX: number, caretX: number, scroll: number, content: UiContentBox, visibleUnits: number): void {
    const start = Math.max(Math.min(anchorX, caretX) - scroll, 0);
    const end = Math.min(Math.max(anchorX, caretX) - scroll, visibleUnits);
    if (end <= start || TextColor.isDefault(field.selectionBackground)) return;
    list.fillRect(content.left + start, content.top, end - start, SELECTION_HEIGHT_UNITS, field.selectionBackground);
}

export function emitTextField(list: UiDrawList, field: Readonly<UiTextField>, state: DrawnFieldState, stateBits: number, content: UiContentBox, metrics: UiTextMetrics): void {
    const text = field.text;
    const composing = showsComposition(text, state);
    const visibleUnits = wholeColumnsIn(content.width);
    const synced = state.syncedText === text;
    const focused = (stateBits & UI_STATE_FOCUSED) !== NO_UI_STATE;
    const offsets = storeShownOffsets(text, state, metrics, runCodePoints, runOffsets);
    const scroll = clampedFieldScroll(state.scrollUnits, offsetsWidth(offsets), visibleUnits, metrics.caretUnits);
    if (focused && synced && !composing) emitSelection(list, field, offsets[state.anchorIndex], offsets[state.caretIndex], scroll, content, visibleUnits);
    const caret = offsets[shownCaretIndex(text, state)] - scroll;
    if (runCodePoints.length > 0) emitVisibleRun(list, runCodePoints, offsets, scroll, content, visibleUnits, field.foreground);
    else {
        storeCodePoints(field.placeholder, runCodePoints);
        emitVisibleRun(list, runCodePoints, glyphOffsets(runCodePoints, metrics, runOffsets), NO_SCROLL, content, visibleUnits, field.placeholderColor);
    }
    if (focused && caret >= 0 && caret < visibleUnits) list.caret(content.left + caret, content.top, field.caretColor);
}
