import {Color} from "../../../src/engine/rendering";
import type {HexColorText} from "../../../src/engine/rendering";
import {RGBA_BYTES} from "../../shopkeeper/art/canvas";
import type {Picture} from "../../shopkeeper/art/canvas";
import {mixedRgb, OPAQUE} from "../../shopkeeper/art/ink";

const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const BYTE = 0xff;
const ALPHA_BYTE = 3;
const HALF = 0.5;
const SIDES: readonly (readonly [x: number, y: number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export const PaperEdge = {Wraps: "Wraps", Ends: "Ends"} as const;

export type PaperEdge = typeof PaperEdge[keyof typeof PaperEdge];

export function rgbOf(color: HexColorText): Color {
    return Color.hex(color);
}

export class Paper implements Picture {
    public readonly rgba: Uint8Array;

    public constructor(public readonly widthPx: number, public readonly heightPx: number, private readonly _edge: PaperEdge = PaperEdge.Ends) {
        this.rgba = new Uint8Array(widthPx * heightPx * RGBA_BYTES);
    }

    public put(x: number, y: number, rgb: Color, alpha: number = OPAQUE): this {
        const at = this.offsetOf(Math.floor(x), Math.floor(y));
        if (at === undefined) return this;
        const before = this.rgba[at + ALPHA_BYTE], shown = alpha < OPAQUE && before > 0 ? mixedRgb(Color.rgb(this.rgba[at], this.rgba[at + 1], this.rgba[at + 2]), rgb, alpha / OPAQUE) : rgb;
        this.rgba[at] = shown >> RED_SHIFT & BYTE;
        this.rgba[at + 1] = shown >> GREEN_SHIFT & BYTE;
        this.rgba[at + 2] = shown & BYTE;
        this.rgba[at + ALPHA_BYTE] = Math.max(before, alpha);
        return this;
    }

    public clear(x: number, y: number): this {
        const at = this.offsetOf(x, y);
        if (at !== undefined) this.rgba[at + ALPHA_BYTE] = 0;
        return this;
    }

    public alphaAt(x: number, y: number): number {
        const at = this.offsetOf(x, y);
        return at === undefined ? 0 : this.rgba[at + ALPHA_BYTE];
    }

    public each(color: (x: number, y: number) => Color | undefined): this {
        for (let y = 0; y < this.heightPx; y++) for (let x = 0; x < this.widthPx; x++) {
            const rgb = color(x, y);
            if (rgb !== undefined) this.put(x, y, rgb);
        }
        return this;
    }

    public rect(left: number, top: number, width: number, height: number, rgb: Color, alpha: number = OPAQUE): this {
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) this.put(left + x, top + y, rgb, alpha);
        return this;
    }

    public ellipse(centreX: number, centreY: number, radiusX: number, radiusY: number, rgb: Color, alpha: number = OPAQUE): this {
        for (let y = Math.floor(centreY - radiusY); y <= centreY + radiusY; y++) for (let x = Math.floor(centreX - radiusX); x <= centreX + radiusX; x++) {
            if (((x + HALF - centreX) / radiusX) ** 2 + ((y + HALF - centreY) / radiusY) ** 2 <= 1) this.put(x, y, rgb, alpha);
        }
        return this;
    }

    public outline(rgb: Color): this {
        const edges: (readonly [number, number])[] = [];
        for (let y = 0; y < this.heightPx; y++) for (let x = 0; x < this.widthPx; x++) {
            if (this.alphaAt(x, y) !== OPAQUE && SIDES.some(([dx, dy]) => this.alphaAt(x + dx, y + dy) === OPAQUE)) edges.push([x, y]);
        }
        for (const [x, y] of edges) this.put(x, y, rgb);
        return this;
    }

    public paste({widthPx, heightPx, rgba}: Picture, left: number, top: number): this {
        for (let y = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++) {
            const from = (y * widthPx + x) * RGBA_BYTES;
            if (rgba[from + ALPHA_BYTE] > 0) this.put(left + x, top + y, Color.rgb(rgba[from], rgba[from + 1], rgba[from + 2]), rgba[from + ALPHA_BYTE]);
        }
        return this;
    }

    public part(left: number, top: number, width: number, height: number): Paper {
        const part = new Paper(width, height);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            const from = this.offsetOf(left + x, top + y);
            if (from !== undefined) part.rgba.set(this.rgba.subarray(from, from + RGBA_BYTES), (y * width + x) * RGBA_BYTES);
        }
        return part;
    }

    private offsetOf(x: number, y: number): number | undefined {
        if (this._edge === PaperEdge.Wraps) return ((y % this.heightPx + this.heightPx) % this.heightPx * this.widthPx + (x % this.widthPx + this.widthPx) % this.widthPx) * RGBA_BYTES;
        return x < 0 || y < 0 || x >= this.widthPx || y >= this.heightPx ? undefined : (y * this.widthPx + x) * RGBA_BYTES;
    }
}
