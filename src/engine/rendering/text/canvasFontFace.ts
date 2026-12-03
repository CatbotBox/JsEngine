import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../screenUnits";
import {FALLBACK_ASCENT_PER_EM, FALLBACK_DESCENT_PER_EM, FontFaceGlyphs, fontAt} from "./fontFaceGlyphs";
import type {FontFaceGlyph} from "./fontFaceGlyphs";
import type {GlyphCanvasContext, GlyphCanvasFactory} from "./glyphCanvas";

export const ADVANCE_STEPS_PER_UNIT = 64;
export const FONT_FACE_REFERENCE_SIZE_PX = 100;
export const FALLBACK_ADVANCE_PER_EM = 0.5;

const FONT_BOX_PROBE_TEXT = "M";
const MEASURING_CANVAS_SIZE_PX = 1;
const NOT_MEASURED = -1;

export function quantisedAdvanceUnits(units: number): number {
    return Math.round(units * ADVANCE_STEPS_PER_UNIT) / ADVANCE_STEPS_PER_UNIT;
}

function perEmOr(valuePx: number | undefined, fallbackPerEm: number): number {
    return valuePx !== undefined && valuePx > 0 ? valuePx / FONT_FACE_REFERENCE_SIZE_PX : fallbackPerEm;
}

export class CanvasFontFace {
    private readonly _advanceUnits = new Map<number, number>();
    private readonly _glyphs: FontFaceGlyphs;
    private _measuring: GlyphCanvasContext | undefined;
    private _ascentPerEm = NOT_MEASURED;
    private _descentPerEm = NOT_MEASURED;

    public constructor(private readonly createContext: GlyphCanvasFactory, public readonly family: string, public readonly sizeRows: number) {
        this._glyphs = new FontFaceGlyphs(createContext, family);
    }

    public get ascentPerEm(): number {
        if (this._ascentPerEm === NOT_MEASURED) this.measureFontBox();
        return this._ascentPerEm;
    }

    public get descentPerEm(): number {
        if (this._descentPerEm === NOT_MEASURED) this.measureFontBox();
        return this._descentPerEm;
    }

    public advanceUnits(codePoint: number): number {
        let units = this._advanceUnits.get(codePoint);
        if (units === undefined) this._advanceUnits.set(codePoint, units = this.measuredAdvanceUnits(codePoint));
        return units;
    }

    public fontPxForRow(rowHeightPx: number): number {
        return this.sizeRows * rowHeightPx;
    }

    public glyph(codePoint: number, fontPx: number): FontFaceGlyph {
        return this._glyphs.glyph(codePoint, fontPx);
    }

    private measuring(): GlyphCanvasContext {
        if (this._measuring !== undefined) return this._measuring;
        const context = this.createContext(MEASURING_CANVAS_SIZE_PX, MEASURING_CANVAS_SIZE_PX);
        context.font = fontAt(FONT_FACE_REFERENCE_SIZE_PX, this.family);
        return this._measuring = context;
    }

    private measuredAdvanceUnits(codePoint: number): number {
        const widthPx = this.measuring().measureText(String.fromCodePoint(codePoint)).width;
        const advancePerEm = Number.isFinite(widthPx) && widthPx >= 0 ? widthPx / FONT_FACE_REFERENCE_SIZE_PX : FALLBACK_ADVANCE_PER_EM;
        return quantisedAdvanceUnits(advancePerEm * this.sizeRows * SCREEN_UNIT_HEIGHT_PER_WIDTH);
    }

    private measureFontBox(): void {
        const metrics = this.measuring().measureText(FONT_BOX_PROBE_TEXT);
        this._ascentPerEm = perEmOr(metrics.fontBoundingBoxAscent, FALLBACK_ASCENT_PER_EM);
        this._descentPerEm = perEmOr(metrics.fontBoundingBoxDescent, FALLBACK_DESCENT_PER_EM);
    }
}
