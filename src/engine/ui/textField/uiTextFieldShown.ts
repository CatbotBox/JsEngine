import {codePointCount, storeCodePoints} from "../text/codePoints";
import {glyphOffsets, offsetsWidth} from "../text/glyphOffsets";
import {composedCaretIndex, composedText, isComposing} from "../text/textComposition";
import {clampedFieldScroll} from "../text/textFieldGeometry";
import {visibleTextUnits} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import type {UiTextFieldState} from "./uiTextFieldState";

export type ShownFieldState = Readonly<Pick<UiTextFieldState, "caretIndex" | "anchorIndex" | "scrollUnits" | "syncedText" | "preedit" | "preeditCaret">>;

export function showsComposition(text: string, state: ShownFieldState): boolean {
    return state.syncedText === text && isComposing(state);
}

export function shownFieldText(text: string, state: ShownFieldState): string {
    return showsComposition(text, state) ? composedText(text, state) : text;
}

export function shownCaretIndex(text: string, state: ShownFieldState): number {
    if (state.syncedText !== text) return codePointCount(text);
    return isComposing(state) ? composedCaretIndex(state) : state.caretIndex;
}

export function shownFieldScroll(scrollUnits: number, offsets: readonly number[], contentWidth: number, metrics: UiTextMetrics): number {
    return clampedFieldScroll(scrollUnits, offsetsWidth(offsets), visibleTextUnits(contentWidth, metrics), metrics.caretUnits);
}

export function storeShownOffsets(text: string, state: ShownFieldState, metrics: UiTextMetrics, codePoints: number[], offsets: number[]): number[] {
    storeCodePoints(shownFieldText(text, state), codePoints);
    return glyphOffsets(codePoints, metrics, offsets);
}
