import type {GlyphCanvasContext, GlyphCanvasFactory, GlyphCanvasMetrics} from "./glyphCanvas";

export interface FontFaceGlyph {
    readonly mask: Uint8Array;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly leftPx: number;
    readonly topPx: number;
}

export const EMPTY_FONT_FACE_GLYPH: FontFaceGlyph = {mask: new Uint8Array(0), widthPx: 0, heightPx: 0, leftPx: 0, topPx: 0};
export const FALLBACK_ASCENT_PER_EM = 0.8;
export const FALLBACK_DESCENT_PER_EM = 0.2;
export const MASK_PADDING_PX = 1;
export const SCRATCH_WIDTH_EMS = 4;
export const SCRATCH_HEIGHT_EMS = 2;

const GLYPH_FILL_STYLE = "#ffffff";
const GLYPH_TEXT_ALIGN = "left";
const GLYPH_TEXT_BASELINE = "alphabetic";
const RGBA_BYTES_PER_PIXEL = 4;
const ALPHA_BYTE = 3;
const PADDED_SIDES = 2;

interface GlyphBounds {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
}

interface SizedGlyphs {
    readonly context: GlyphCanvasContext;
    readonly scratchWidthPx: number;
    readonly scratchHeightPx: number;
    readonly glyphs: Map<number, FontFaceGlyph>;
}

export function fontAt(fontPx: number, family: string): string {
    return `${fontPx}px ${family}`;
}

function inkBounds(metrics: GlyphCanvasMetrics, fontPx: number): GlyphBounds {
    const {actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent} = metrics;
    if (left !== undefined && right !== undefined && ascent !== undefined && descent !== undefined) return {left: -left, right, top: -ascent, bottom: descent};
    const fontAscent = metrics.fontBoundingBoxAscent ?? fontPx * FALLBACK_ASCENT_PER_EM;
    return {left: 0, right: metrics.width, top: -fontAscent, bottom: metrics.fontBoundingBoxDescent ?? fontPx * FALLBACK_DESCENT_PER_EM};
}

export class FontFaceGlyphs {
    private readonly _bySize = new Map<number, SizedGlyphs>();

    public constructor(private readonly createContext: GlyphCanvasFactory, private readonly family: string) {
    }

    public glyph(codePoint: number, fontPx: number): FontFaceGlyph {
        const sized = this.sized(fontPx);
        let glyph = sized.glyphs.get(codePoint);
        if (glyph === undefined) sized.glyphs.set(codePoint, glyph = this.rasterized(sized, codePoint, fontPx));
        return glyph;
    }

    private sized(fontPx: number): SizedGlyphs {
        let sized = this._bySize.get(fontPx);
        if (sized !== undefined) return sized;
        const scratchWidthPx = Math.ceil(fontPx * SCRATCH_WIDTH_EMS) + PADDED_SIDES * MASK_PADDING_PX;
        const scratchHeightPx = Math.ceil(fontPx * SCRATCH_HEIGHT_EMS) + PADDED_SIDES * MASK_PADDING_PX;
        const context = this.createContext(scratchWidthPx, scratchHeightPx);
        context.font = fontAt(fontPx, this.family);
        context.fillStyle = GLYPH_FILL_STYLE;
        context.textAlign = GLYPH_TEXT_ALIGN;
        context.textBaseline = GLYPH_TEXT_BASELINE;
        this._bySize.set(fontPx, sized = {context, scratchWidthPx, scratchHeightPx, glyphs: new Map()});
        return sized;
    }

    private rasterized(sized: SizedGlyphs, codePoint: number, fontPx: number): FontFaceGlyph {
        const context = sized.context, text = String.fromCodePoint(codePoint);
        const ink = inkBounds(context.measureText(text), fontPx);
        if (!(ink.right > ink.left && ink.bottom > ink.top)) return EMPTY_FONT_FACE_GLYPH;
        const leftPx = Math.floor(ink.left) - MASK_PADDING_PX, topPx = Math.floor(ink.top) - MASK_PADDING_PX;
        const widthPx = Math.min(Math.ceil(ink.right) + MASK_PADDING_PX - leftPx, sized.scratchWidthPx);
        const heightPx = Math.min(Math.ceil(ink.bottom) + MASK_PADDING_PX - topPx, sized.scratchHeightPx);
        context.clearRect(0, 0, widthPx, heightPx);
        context.fillText(text, -leftPx, -topPx);
        const rgba = context.getImageData(0, 0, widthPx, heightPx).data;
        const mask = new Uint8Array(widthPx * heightPx);
        for (let pixel = 0; pixel < mask.length; pixel++) mask[pixel] = rgba[pixel * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE];
        return {mask, widthPx, heightPx, leftPx, topPx};
    }
}
