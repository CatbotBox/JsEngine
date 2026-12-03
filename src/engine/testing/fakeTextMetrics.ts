import type {UiTextMetrics} from "../ui/text/textMetrics";

const NARROW_CODE_POINT = 0x69;
const WIDE_CODE_POINT = 0x57;

export const NARROW_ADVANCE = 0.5;
export const WIDE_ADVANCE = 1.5;
export const PLAIN_ADVANCE = 1;
export const FAKE_CARET_UNITS = 0.5;

export function fakeAdvanceOf(codePoint: number): number {
    if (codePoint === NARROW_CODE_POINT) return NARROW_ADVANCE;
    return codePoint === WIDE_CODE_POINT ? WIDE_ADVANCE : PLAIN_ADVANCE;
}

export const FAKE_TEXT_METRICS: UiTextMetrics = {advanceOf: fakeAdvanceOf, caretUnits: FAKE_CARET_UNITS};
