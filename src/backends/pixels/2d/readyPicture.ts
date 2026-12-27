import {RGBA_BYTES_PER_PIXEL} from "../pixelFrame";
import type {Color} from "../../../engine/rendering/color";
import {OPAQUE_ALPHA, PIXEL_ALPHA_SHIFT, PIXEL_RGB_BITS, TRANSPARENT_ALPHA} from "../pixelPacking";
import {SpriteSourceRow} from "./spriteSourceRow";

const ALPHA_BYTE_OFFSET = 3;
const FULL_OPACITY = 1;
const NO_DEPTH = 0;
const FIRST_COLUMN = 0;
const NOTHING = 0;
const TRANSLUCENT = 1;

export const SOLID = 2;
export const RUN_START = 0;
export const RUN_END = 1;
export const RUN_KIND = 2;
export const RUN_FIELDS = 3;

export interface SpritePixelSource {
    readonly sizeX: number;
    readonly sizeY: number;
    readonly rgba: Uint8Array;
}

function kindOf(pixel: number): number {
    const alpha = pixel >>> PIXEL_ALPHA_SHIFT;
    if (alpha === TRANSPARENT_ALPHA) return NOTHING;
    return alpha === OPAQUE_ALPHA ? SOLID : TRANSLUCENT;
}

export class ReadyPicture {
    public readonly pixels: Int32Array;
    public readonly runs: Uint16Array;
    public readonly firstRunOfRow: Int32Array;
    public readonly rows: number;
    public lastDrawnFrame = 0;

    public constructor(image: SpritePixelSource, public readonly widthPx: number, tint: Color) {
        const {sizeX, sizeY} = image, sourceRow = new SpriteSourceRow(), runs: number[] = [];
        this.rows = sizeY;
        this.pixels = new Int32Array(widthPx * sizeY);
        this.firstRunOfRow = new Int32Array(sizeY + 1);
        sourceRow.begin(sizeX, tint, FULL_OPACITY, NO_DEPTH, Number.POSITIVE_INFINITY);
        for (let row = 0; row < sizeY; row++) {
            this.scaleRow(image, row, sourceRow);
            this.firstRunOfRow[row] = runs.length;
            this.collectRuns(row, runs);
        }
        this.firstRunOfRow[sizeY] = runs.length;
        this.runs = Uint16Array.from(runs);
    }

    public get bytes(): number {
        return this.pixels.byteLength + this.runs.byteLength + this.firstRunOfRow.byteLength;
    }

    private scaleRow({sizeX, rgba}: SpritePixelSource, row: number, sourceRow: SpriteSourceRow): void {
        const {pixels, widthPx} = this, to = row * widthPx, from = row * sizeX;
        sourceRow.load(rgba, from, FIRST_COLUMN, sizeX - 1);
        for (let x = 0; x < widthPx; x++) {
            const column = Math.floor(x * sizeX / widthPx), alpha = rgba[(from + column) * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE_OFFSET];
            if (alpha !== TRANSPARENT_ALPHA) pixels[to + x] = (sourceRow.pixels[column] & PIXEL_RGB_BITS) | (alpha << PIXEL_ALPHA_SHIFT);
        }
    }

    private collectRuns(row: number, runs: number[]): void {
        const {pixels, widthPx} = this, rowStart = row * widthPx;
        for (let x = 0; x < widthPx;) {
            const start = x, kind = kindOf(pixels[rowStart + x]);
            while (x < widthPx && kindOf(pixels[rowStart + x]) === kind) x++;
            if (kind !== NOTHING) runs.push(start, x, kind);
        }
    }
}
