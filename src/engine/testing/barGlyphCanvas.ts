import type {GlyphCanvasContext, GlyphCanvasImage, GlyphCanvasMetrics} from "../rendering/text/glyphCanvas";

export const BAR_ASCENT_PER_EM = 0.75;
export const BAR_DESCENT_PER_EM = 0.25;
export const BAR_INK_WIDTH_PX = 2;
export const DEFAULT_BAR_ADVANCE_PER_EM = 0.5;

const OPAQUE_ALPHA = 255;
const CLEAR_ALPHA = 0;
const RGBA_BYTES_PER_PIXEL = 4;
const ALPHA_BYTE = 3;
const NO_INK_PX = 0;
const FONT_SIZE_END = "px ";

export interface BarGlyphFill {
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly font: string;
}

export class BarGlyphContext implements GlyphCanvasContext {
    public font = "";
    public fillStyle: unknown = "";
    public textAlign = "";
    public textBaseline = "";
    public readonly fills: BarGlyphFill[] = [];
    public readonly measured: string[] = [];
    private readonly _alpha: Uint8Array;

    public constructor(public readonly widthPx: number, public readonly heightPx: number, private readonly advancesPerEm: ReadonlyMap<string, number>, private readonly advancesByFont: ReadonlyMap<string, number> = new Map()) {
        this._alpha = new Uint8Array(widthPx * heightPx);
    }

    public get fontPx(): number {
        return parseFloat(this.font);
    }

    public get fontFamily(): string {
        return this.font.slice(this.font.indexOf(FONT_SIZE_END) + FONT_SIZE_END.length);
    }

    public measureText(text: string): GlyphCanvasMetrics {
        this.measured.push(text);
        const fontPx = this.fontPx;
        return {
            width: (this.advancesByFont.get(this.fontFamily) ?? this.advancesPerEm.get(text) ?? DEFAULT_BAR_ADVANCE_PER_EM) * fontPx,
            fontBoundingBoxAscent: BAR_ASCENT_PER_EM * fontPx,
            fontBoundingBoxDescent: BAR_DESCENT_PER_EM * fontPx,
            actualBoundingBoxLeft: NO_INK_PX,
            actualBoundingBoxRight: BAR_INK_WIDTH_PX,
            actualBoundingBoxAscent: Math.round(BAR_ASCENT_PER_EM * fontPx),
            actualBoundingBoxDescent: NO_INK_PX,
        };
    }

    public clearRect(x: number, y: number, width: number, height: number): void {
        this.paint(x, y, x + width, y + height, CLEAR_ALPHA);
    }

    public fillText(text: string, x: number, y: number): void {
        this.fills.push({text, x, y, font: this.font});
        this.paint(x, y - Math.round(BAR_ASCENT_PER_EM * this.fontPx), x + BAR_INK_WIDTH_PX, y, OPAQUE_ALPHA);
    }

    public getImageData(x: number, y: number, width: number, height: number): GlyphCanvasImage {
        const data = new Uint8Array(width * height * RGBA_BYTES_PER_PIXEL);
        for (let row = 0; row < height; row++) {
            for (let column = 0; column < width; column++) data[(row * width + column) * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE] = this._alpha[(y + row) * this.widthPx + x + column];
        }
        return {data};
    }

    private paint(left: number, top: number, right: number, bottom: number, alpha: number): void {
        for (let row = Math.max(0, top); row < Math.min(this.heightPx, bottom); row++) {
            for (let column = Math.max(0, left); column < Math.min(this.widthPx, right); column++) this._alpha[row * this.widthPx + column] = alpha;
        }
    }
}

export class BarGlyphCanvas {
    public readonly contexts: BarGlyphContext[] = [];

    public constructor(private readonly advancesPerEm: ReadonlyMap<string, number> = new Map(), private readonly advancesByFont: ReadonlyMap<string, number> = new Map()) {
    }

    public readonly create = (widthPx: number, heightPx: number): BarGlyphContext => {
        const context = new BarGlyphContext(widthPx, heightPx, this.advancesPerEm, this.advancesByFont);
        this.contexts.push(context);
        return context;
    };
}
