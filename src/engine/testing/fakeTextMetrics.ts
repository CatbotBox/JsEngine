import {UI_HEADING_FACE} from "../ui/text/textMetrics";
import type {UiTextMetrics} from "../ui/text/textMetrics";

const NARROW_CODE_POINT = 0x69;
const WIDE_CODE_POINT = 0x57;

export const NARROW_ADVANCE = 0.5;
export const WIDE_ADVANCE = 1.5;
export const PLAIN_ADVANCE = 1;
export const FAKE_CARET_UNITS = 0.5;
export const HEADING_ADVANCE = 2;

export function fakeAdvanceOf(codePoint: number): number {
    if (codePoint === NARROW_CODE_POINT) return NARROW_ADVANCE;
    return codePoint === WIDE_CODE_POINT ? WIDE_ADVANCE : PLAIN_ADVANCE;
}

export const FAKE_TEXT_METRICS: UiTextMetrics = {advanceOf: fakeAdvanceOf, caretUnits: FAKE_CARET_UNITS};

export const FAKE_TWO_FACE_METRICS: UiTextMetrics = {advanceOf: (codePoint, face) => face === UI_HEADING_FACE ? HEADING_ADVANCE : fakeAdvanceOf(codePoint), caretUnits: FAKE_CARET_UNITS};

const FIRST_VERSION = 0;
const UNSCALED = 1;

export class RescalableFakeTextMetrics implements UiTextMetrics {
    public readonly caretUnits = FAKE_CARET_UNITS;
    private _version = FIRST_VERSION;
    private _scale = UNSCALED;

    public get version(): number {
        return this._version;
    }

    public advanceOf(codePoint: number): number {
        return fakeAdvanceOf(codePoint) * this._scale;
    }

    public rescale(scale: number): void {
        this._scale = scale;
        this._version++;
    }
}
