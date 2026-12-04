import {TextColor} from "../../rendering/textColor";
import {storeCodePoints} from "../text/codePoints";
import {clampedFieldScroll} from "../text/textFieldGeometry";
import {visibleTextUnits} from "../text/textMetrics";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiDrawList} from "../node/uiDrawList";
import {NO_UI_STATE, UI_STATE_FOCUSED} from "../node/uiState";
import type {UiTextField} from "../textField/uiTextField";
import {shownCaretIndex, shownFieldText, showsComposition} from "../textField/uiTextFieldShown";
import type {ShownFieldState} from "../textField/uiTextFieldShown";
import {lineEndOf, lineOfIndex, storeLineOffsets, storeLineStarts, unitsBeforeIndex, widestLineUnits} from "./textAreaLines";
import {clampedScrollRows, wholeRowsIn} from "./textAreaScroll";
import type {UiTextAreaState} from "./uiTextAreaState";

export type DrawnAreaScroll = Readonly<Pick<UiTextAreaState, "scrollUnits" | "scrollRows">>;

const SPACE = 0x20;
const SELECTION_HEIGHT_UNITS = 1;
const NO_SCROLL = 0;
const NO_LINE_BREAK_UNITS = 0;

const shownCodePoints: number[] = [];
const lineStarts: number[] = [];
const lineOffsets: number[] = [];

function emitLineRun(list: UiDrawList, codePoints: readonly number[], start: number, offsets: readonly number[], scroll: number, left: number, top: number, visibleUnits: number, color: TextColor): void {
    let opened = false;
    for (let i = 0; i < offsets.length - 1; i++) {
        const glyphStart = offsets[i] - scroll, glyphEnd = offsets[i + 1] - scroll;
        if (glyphStart >= visibleUnits) return;
        if (glyphEnd <= 0) continue;
        if (!opened) list.beginProseText(left + glyphStart, top, color);
        opened = true;
        list.addGlyph(codePoints[start + i], glyphEnd - glyphStart);
    }
}

function emitLineSelection(list: UiDrawList, offsets: readonly number[], lineStart: number, lineEnd: number, selectionStart: number, selectionEnd: number, lineBreakUnits: number, scroll: number, left: number, top: number, visibleUnits: number, color: TextColor): void {
    const from = Math.max(selectionStart, lineStart), to = Math.min(selectionEnd, lineEnd);
    if (from > to) return;
    const selectsLineBreak = selectionEnd > lineEnd;
    const start = Math.max(offsets[from - lineStart] - scroll, 0);
    const end = Math.min(offsets[to - lineStart] + (selectsLineBreak ? lineBreakUnits : NO_LINE_BREAK_UNITS) - scroll, visibleUnits);
    if (end > start) list.fillRect(left + start, top, end - start, SELECTION_HEIGHT_UNITS, color);
}

function emitPlaceholder(list: UiDrawList, field: Readonly<UiTextField>, content: UiContentBox, visibleUnits: number): void {
    storeCodePoints(field.placeholder, shownCodePoints);
    const offsets = storeLineOffsets(shownCodePoints, 0, shownCodePoints.length, list.textMetrics, lineOffsets);
    emitLineRun(list, shownCodePoints, 0, offsets, NO_SCROLL, content.left, content.top, visibleUnits, field.placeholderColor);
}

export function emitTextArea(list: UiDrawList, field: Readonly<UiTextField>, state: ShownFieldState, scroll: DrawnAreaScroll, stateBits: number, content: UiContentBox): void {
    const metrics = list.textMetrics, text = field.text;
    const visibleUnits = visibleTextUnits(content.width, metrics), visibleRows = wholeRowsIn(content.height);
    const focused = (stateBits & UI_STATE_FOCUSED) !== NO_UI_STATE;
    storeCodePoints(shownFieldText(text, state), shownCodePoints);
    const caretIndex = shownCaretIndex(text, state);
    if (shownCodePoints.length === 0) {
        emitPlaceholder(list, field, content, visibleUnits);
        if (focused) list.caret(content.left, content.top, field.caretColor);
        return;
    }
    const codePoints = shownCodePoints, starts = storeLineStarts(codePoints, lineStarts);
    const scrollRows = clampedScrollRows(scroll.scrollRows, starts.length, visibleRows);
    const scrollUnits = clampedFieldScroll(scroll.scrollUnits, widestLineUnits(codePoints, starts, metrics), visibleUnits, metrics.caretUnits);
    const selectionStart = Math.min(state.anchorIndex, state.caretIndex), selectionEnd = Math.max(state.anchorIndex, state.caretIndex);
    const showsSelection = focused && state.syncedText === text && !showsComposition(text, state) && selectionEnd > selectionStart && !TextColor.isDefault(field.selectionBackground);
    const lineBreakUnits = metrics.advanceOf(SPACE);
    const lastLine = Math.min(starts.length, scrollRows + visibleRows);
    for (let line = scrollRows; line < lastLine; line++) {
        const start = starts[line], end = lineEndOf(codePoints, starts, line), top = content.top + line - scrollRows;
        const offsets = storeLineOffsets(codePoints, start, end, metrics, lineOffsets);
        if (showsSelection) emitLineSelection(list, offsets, start, end, selectionStart, selectionEnd, lineBreakUnits, scrollUnits, content.left, top, visibleUnits, field.selectionBackground);
        emitLineRun(list, codePoints, start, offsets, scrollUnits, content.left, top, visibleUnits, field.foreground);
    }
    if (!focused) return;
    const caretLine = lineOfIndex(starts, caretIndex);
    const caretX = unitsBeforeIndex(codePoints, starts[caretLine], caretIndex, metrics) - scrollUnits;
    const caretRow = caretLine - scrollRows;
    if (caretRow >= 0 && caretRow < visibleRows && caretX >= 0 && caretX < visibleUnits) list.caret(content.left + caretX, content.top + caretRow, field.caretColor);
}
