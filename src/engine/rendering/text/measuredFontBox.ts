import type {GlyphCanvasContext} from "./glyphCanvas";

const MEASURED_TEXT = "M";
const FALLBACK_WIDTH_PER_EM = 0.6;
const FALLBACK_ASCENT_PER_EM = 0.8;
const FALLBACK_DESCENT_PER_EM = 0.2;

export interface FontBox {
    readonly advancePx: number;
    readonly ascentPx: number;
    readonly descentPx: number;
}

function positiveOr(value: number | undefined, fallback: number): number {
    return value !== undefined && value > 0 ? value : fallback;
}

export function measuredFontBox(context: Pick<GlyphCanvasContext, "measureText">, fontSizePx: number): FontBox {
    const metrics = context.measureText(MEASURED_TEXT);
    return {
        advancePx: positiveOr(metrics.width, fontSizePx * FALLBACK_WIDTH_PER_EM),
        ascentPx: positiveOr(metrics.fontBoundingBoxAscent, fontSizePx * FALLBACK_ASCENT_PER_EM),
        descentPx: positiveOr(metrics.fontBoundingBoxDescent, fontSizePx * FALLBACK_DESCENT_PER_EM),
    };
}
