import type {World} from "../../engine/core";
import {glyphSizeKey} from "../../engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {HALF} from "../../engine/math/units";

export interface GlyphCanvasMetrics {
    readonly width: number;
    readonly fontBoundingBoxAscent?: number;
    readonly fontBoundingBoxDescent?: number;
}

export interface GlyphCanvasImage {
    readonly data: ArrayLike<number>;
}

export interface GlyphCanvasContext {
    font: string;
    fillStyle: unknown;
    textAlign: string;
    textBaseline: string;
    measureText(text: string): GlyphCanvasMetrics;
    clearRect(x: number, y: number, width: number, height: number): void;
    fillText(text: string, x: number, y: number): void;
    getImageData(x: number, y: number, width: number, height: number): GlyphCanvasImage;
}

export type GlyphCanvasFactory = (widthPx: number, heightPx: number) => GlyphCanvasContext;

export interface GlyphCanvasContextOptions {
    readonly willReadFrequently: boolean;
}

export interface GlyphCanvas {
    getContext(contextId: "2d", options?: GlyphCanvasContextOptions): GlyphCanvasContext | null;
}

export interface GlyphCanvasScope {
    readonly OffscreenCanvas?: new (widthPx: number, heightPx: number) => GlyphCanvas;
}

export const DEFAULT_GLYPH_FONT_FAMILY = "monospace";

const MEASURED_TEXT = "M";
const REFERENCE_FONT_SIZE_PX = 100;
const FALLBACK_WIDTH_PER_EM = 0.6;
const FALLBACK_ASCENT_PER_EM = 0.8;
const FALLBACK_DESCENT_PER_EM = 0.2;
const GLYPH_FILL_STYLE = "#ffffff";
const GLYPH_TEXT_ALIGN = "left";
const GLYPH_TEXT_BASELINE = "alphabetic";
const RGBA_BYTES_PER_PIXEL = 4;
const ALPHA_BYTE = 3;
const PROBE_CANVAS_SIZE_PX = 1;
const CONTEXT_OPTIONS: GlyphCanvasContextOptions = {willReadFrequently: true};

interface FontBox {
    readonly advancePx: number;
    readonly ascentPx: number;
    readonly descentPx: number;
}

interface SizedGlyphs {
    readonly context: GlyphCanvasContext;
    readonly originX: number;
    readonly baselineY: number;
    readonly masks: Map<number, Uint8Array>;
}

function positiveOr(value: number | undefined, fallback: number): number {
    return value !== undefined && value > 0 ? value : fallback;
}

function measuredFontBox(context: GlyphCanvasContext, fontSizePx: number): FontBox {
    const metrics = context.measureText(MEASURED_TEXT);
    return {
        advancePx: positiveOr(metrics.width, fontSizePx * FALLBACK_WIDTH_PER_EM),
        ascentPx: positiveOr(metrics.fontBoundingBoxAscent, fontSizePx * FALLBACK_ASCENT_PER_EM),
        descentPx: positiveOr(metrics.fontBoundingBoxDescent, fontSizePx * FALLBACK_DESCENT_PER_EM),
    };
}

function fittedFontSizePx(reference: FontBox, widthPx: number, heightPx: number): number {
    const sizeForWidth = widthPx * REFERENCE_FONT_SIZE_PX / reference.advancePx;
    const sizeForHeight = heightPx * REFERENCE_FONT_SIZE_PX / (reference.ascentPx + reference.descentPx);
    return Math.min(sizeForWidth, sizeForHeight);
}

export class CanvasGlyphSource implements GlyphSource {
    private readonly _glyphsBySize = new Map<number, SizedGlyphs>();

    public constructor(private readonly createContext: GlyphCanvasFactory, private readonly fontFamily: string = DEFAULT_GLYPH_FONT_FAMILY) {
    }

    public coverage(codePoint: number, widthPx: number, heightPx: number): Uint8Array {
        const glyphs = this.sizedGlyphs(widthPx, heightPx);
        let mask = glyphs.masks.get(codePoint);
        if (mask === undefined) glyphs.masks.set(codePoint, mask = this.rasterized(glyphs, codePoint, widthPx, heightPx));
        return mask;
    }

    private sizedGlyphs(widthPx: number, heightPx: number): SizedGlyphs {
        const sizeKey = glyphSizeKey(widthPx, heightPx);
        let glyphs = this._glyphsBySize.get(sizeKey);
        if (glyphs === undefined) this._glyphsBySize.set(sizeKey, glyphs = this.prepared(widthPx, heightPx));
        return glyphs;
    }

    private prepared(widthPx: number, heightPx: number): SizedGlyphs {
        const context = this.createContext(widthPx, heightPx);
        context.font = this.fontAt(REFERENCE_FONT_SIZE_PX);
        const fontSizePx = fittedFontSizePx(measuredFontBox(context, REFERENCE_FONT_SIZE_PX), widthPx, heightPx);
        context.font = this.fontAt(fontSizePx);
        const box = measuredFontBox(context, fontSizePx);
        context.fillStyle = GLYPH_FILL_STYLE;
        context.textAlign = GLYPH_TEXT_ALIGN;
        context.textBaseline = GLYPH_TEXT_BASELINE;
        return {
            context,
            originX: (widthPx - box.advancePx) * HALF,
            baselineY: (heightPx - box.ascentPx - box.descentPx) * HALF + box.ascentPx,
            masks: new Map(),
        };
    }

    private rasterized(glyphs: SizedGlyphs, codePoint: number, widthPx: number, heightPx: number): Uint8Array {
        const context = glyphs.context;
        context.clearRect(0, 0, widthPx, heightPx);
        context.fillText(String.fromCodePoint(codePoint), glyphs.originX, glyphs.baselineY);
        const rgba = context.getImageData(0, 0, widthPx, heightPx).data;
        const mask = new Uint8Array(widthPx * heightPx);
        for (let pixel = 0; pixel < mask.length; pixel++) mask[pixel] = rgba[pixel * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE];
        return mask;
    }

    private fontAt(fontSizePx: number): string {
        return `${fontSizePx}px ${this.fontFamily}`;
    }
}

export function canvasGlyphSourceIn(scope: GlyphCanvasScope): CanvasGlyphSource | undefined {
    const Canvas = scope.OffscreenCanvas;
    if (Canvas === undefined || new Canvas(PROBE_CANVAS_SIZE_PX, PROBE_CANVAS_SIZE_PX).getContext("2d") === null) return undefined;
    return new CanvasGlyphSource((widthPx, heightPx) => {
        const context = new Canvas(widthPx, heightPx).getContext("2d", CONTEXT_OPTIONS);
        if (context === null) throw new Error(`OffscreenCanvas gave no 2d context for a ${widthPx}x${heightPx} px glyph`);
        return context;
    });
}

export function insertHostGlyphSource(world: World, scope: GlyphCanvasScope = globalThis as unknown as GlyphCanvasScope): void {
    const source = canvasGlyphSourceIn(scope);
    if (source !== undefined) world.resources.insert(new HostGlyphSource(source));
}
