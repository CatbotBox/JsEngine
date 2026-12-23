import {TextColor} from "../../rendering/textColor";
import {storeCodePoints} from "../text/codePoints";
import {glyphOffsets} from "../text/glyphOffsets";
import {visibleTextUnits} from "../text/textMetrics";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiDrawList} from "../node/uiDrawList";
import {NO_UI_STATE, UI_STATE_FOCUSED} from "../node/uiState";
import type {UiTextField} from "./uiTextField";
import {shownCaretIndex, shownFieldScroll, showsComposition, storeShownOffsets} from "./uiTextFieldShown";
import type {ShownFieldState} from "./uiTextFieldShown";
import type {UiTextFieldState} from "./uiTextFieldState";

export type DrawnFieldState = ShownFieldState & Readonly<Pick<UiTextFieldState, "unfocusedText">>;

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
        if (!opened) list.beginProseText(content.left + start, content.top, color);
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

function emitUnscrolled(list: UiDrawList, text: string, content: UiContentBox, color: TextColor): void {
    const metrics = list.textMetrics;
    storeCodePoints(text, runCodePoints);
    emitVisibleRun(list, runCodePoints, glyphOffsets(runCodePoints, metrics, runOffsets), NO_SCROLL, content, visibleTextUnits(content.width, metrics), color);
}

export function emitTextField(list: UiDrawList, field: Readonly<UiTextField>, state: DrawnFieldState, stateBits: number, content: UiContentBox): void {
    const focused = (stateBits & UI_STATE_FOCUSED) !== NO_UI_STATE;
    if (!focused && state.unfocusedText.length > 0) {
        emitUnscrolled(list, state.unfocusedText, content, field.foreground);
        return;
    }
    const metrics = list.textMetrics;
    const text = field.text;
    const composing = showsComposition(text, state);
    const visibleUnits = visibleTextUnits(content.width, metrics);
    const synced = state.syncedText === text;
    const offsets = storeShownOffsets(text, state, metrics, runCodePoints, runOffsets);
    const scroll = shownFieldScroll(state.scrollUnits, offsets, content.width, metrics);
    if (focused && synced && !composing) emitSelection(list, field, offsets[state.anchorIndex], offsets[state.caretIndex], scroll, content, visibleUnits);
    const caret = offsets[shownCaretIndex(text, state)] - scroll;
    if (runCodePoints.length > 0) emitVisibleRun(list, runCodePoints, offsets, scroll, content, visibleUnits, field.foreground);
    else emitUnscrolled(list, field.placeholder, content, field.placeholderColor);
    if (focused && caret >= 0 && caret < visibleUnits) list.caret(content.left + caret, content.top, field.caretColor);
}
