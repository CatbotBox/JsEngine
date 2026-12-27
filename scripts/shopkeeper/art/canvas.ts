import {Color} from "../../../src/engine/rendering";
import {mixedRgb, OPAQUE, OUTLINE_RGB} from "./ink";
import type {Ink, Palette} from "./ink";

export interface Picture {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly rgba: Uint8Array;
}

export type Point = readonly [x: number, y: number];

export const RGBA_BYTES = 4;
const ALPHA_BYTE = 3;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const BYTE = 0xff;
const LONGEST_REACH_PX = 3;
const LIT_FROM = 3;
const DARK_FROM = -3;
const LIGHT_TONE = 0;
const BASE_TONE = 1;
const DARK_TONE = 2;
const SEAM_SHARE = 0.62;
const HALF = 0.5;
const NEIGHBOURS: readonly Point[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Layer {
    private readonly _inks: (Ink | undefined)[];

    public constructor(public readonly widthPx: number, public readonly heightPx: number, private readonly _headroomPx: number = 0, private readonly _mirrorAxisX: number | undefined = undefined) {
        this._inks = new Array<Ink | undefined>(widthPx * heightPx).fill(undefined);
    }

    public inkAt(x: number, y: number): Ink | undefined {
        return x < 0 || y < 0 || x >= this.widthPx || y >= this.heightPx ? undefined : this._inks[y * this.widthPx + x];
    }

    public put(x: number, y: number, ink: Ink | undefined): this {
        const column = this._mirrorAxisX === undefined ? Math.round(x) : this._mirrorAxisX * 2 - Math.round(x), row = Math.round(y) + this._headroomPx;
        if (column >= 0 && row >= 0 && column < this.widthPx && row < this.heightPx) this._inks[row * this.widthPx + column] = ink;
        return this;
    }

    public stamp(rows: readonly string[], left: number, top: number, palette: Palette): this {
        rows.forEach((row, y) => [...row].forEach((char, x) => {
            const ink = palette[char];
            if (ink !== undefined) this.put(left + x, top + y, ink);
        }));
        return this;
    }

    public rect(left: number, top: number, width: number, height: number, ink: Ink): this {
        for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) this.put(x, y, ink);
        return this;
    }

    public fill(covers: (x: number, y: number) => boolean, ink: Ink): this {
        for (let y = -this._headroomPx; y < this.heightPx - this._headroomPx; y++) for (let x = 0; x < this.widthPx; x++) if (covers(x + HALF, y + HALF)) this.put(x, y, ink);
        return this;
    }

    public ellipse(centreX: number, centreY: number, radiusX: number, radiusY: number, ink: Ink): this {
        return this.fill((x, y) => ((x - centreX) / radiusX) ** 2 + ((y - centreY) / radiusY) ** 2 <= 1, ink);
    }

    public polygon(points: readonly Point[], ink: Ink): this {
        return this.fill((x, y) => {
            let inside = false;
            for (let i = 0, previous = points.length - 1; i < points.length; previous = i++) {
                const [ax, ay] = points[i], [bx, by] = points[previous];
                if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
            }
            return inside;
        }, ink);
    }

    public limb(points: readonly Point[], thicknessPx: number, ink: Ink): this {
        const radius = thicknessPx * HALF;
        return this.fill((x, y) => points.slice(1).some(([bx, by], i) => {
            const [ax, ay] = points[i], dx = bx - ax, dy = by - ay, lengthSquared = dx * dx + dy * dy;
            const along = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared));
            return Math.hypot(x - ax - dx * along, y - ay - dy * along) <= radius;
        }), ink);
    }

    public toneAt(x: number, y: number): Color | undefined {
        const ink = this.inkAt(x, y);
        if (ink === undefined) return undefined;
        if (!ink.shaded) return ink.ramp[BASE_TONE];
        const reach = (dx: number, dy: number): number => {
            let steps = 0;
            while (steps < LONGEST_REACH_PX && this.inkAt(x + dx * (steps + 1), y + dy * (steps + 1))?.ramp === ink.ramp) steps++;
            return steps;
        };
        const lit = reach(1, 0) + reach(0, 1) - reach(-1, 0) - reach(0, -1);
        return ink.ramp[lit >= LIT_FROM ? LIGHT_TONE : lit <= DARK_FROM ? DARK_TONE : BASE_TONE];
    }
}

export class Canvas implements Picture {
    public readonly rgba: Uint8Array;
    private _mirrorAxisX: number | undefined;

    public constructor(public readonly widthPx: number, public readonly heightPx: number, private readonly _headroomPx: number = 0) {
        this.rgba = new Uint8Array(widthPx * heightPx * RGBA_BYTES);
    }

    public turned(axisX: number, draw: () => void): this {
        this._mirrorAxisX = axisX;
        draw();
        this._mirrorAxisX = undefined;
        return this;
    }

    public layer(draw: (layer: Layer) => void): this {
        const layer = new Layer(this.widthPx, this.heightPx, this._headroomPx, this._mirrorAxisX);
        draw(layer);
        this.darkenAround(layer);
        return this.paint(layer);
    }

    public detail(draw: (layer: Layer) => void): this {
        const layer = new Layer(this.widthPx, this.heightPx, this._headroomPx, this._mirrorAxisX);
        draw(layer);
        return this.paint(layer);
    }

    public cut(draw: (layer: Layer) => void): this {
        const layer = new Layer(this.widthPx, this.heightPx, this._headroomPx, this._mirrorAxisX);
        draw(layer);
        this.eachPixel((x, y, index) => {
            if (layer.inkAt(x, y) !== undefined) this.set(index, Color.BLACK, 0);
        });
        return this;
    }

    public outline(rgb: Color = OUTLINE_RGB): this {
        const solid = Uint8Array.from({length: this.widthPx * this.heightPx}, (_, i) => this.rgba[i * RGBA_BYTES + ALPHA_BYTE]);
        this.eachPixel((x, y, index) => {
            if (solid[index] === OPAQUE) return;
            if (NEIGHBOURS.some(([dx, dy]) => this.holds(x + dx, y + dy) && solid[index + dy * this.widthPx + dx] === OPAQUE)) this.set(index, rgb, OPAQUE);
        });
        return this;
    }

    public beneath(draw: (layer: Layer) => void): this {
        const layer = new Layer(this.widthPx, this.heightPx, this._headroomPx, this._mirrorAxisX);
        draw(layer);
        this.eachPixel((x, y, index) => {
            const ink = layer.inkAt(x, y);
            if (ink !== undefined && this.rgba[index * RGBA_BYTES + ALPHA_BYTE] === 0) this.set(index, layer.toneAt(x, y)!, ink.alpha);
        });
        return this;
    }

    public glow(draw: (layer: Layer) => void): this {
        const layer = new Layer(this.widthPx, this.heightPx, this._headroomPx, this._mirrorAxisX);
        draw(layer);
        this.eachPixel((x, y, index) => {
            const ink = layer.inkAt(x, y);
            if (ink !== undefined) this.set(index, ink.ramp[BASE_TONE], Math.min(OPAQUE, this.rgba[index * RGBA_BYTES + ALPHA_BYTE] + ink.alpha));
        });
        return this;
    }

    private paint(layer: Layer): this {
        this.eachPixel((x, y, index) => {
            const ink = layer.inkAt(x, y);
            if (ink === undefined) return;
            const covered = this.rgba[index * RGBA_BYTES + ALPHA_BYTE] === OPAQUE && ink.alpha !== OPAQUE, rgb = layer.toneAt(x, y)!;
            this.set(index, covered ? mixedRgb(this.rgbAt(index), rgb, ink.alpha / OPAQUE) : rgb, covered ? OPAQUE : ink.alpha);
        });
        return this;
    }

    private darkenAround(layer: Layer): void {
        this.eachPixel((x, y, index) => {
            if (layer.inkAt(x, y) !== undefined || this.rgba[index * RGBA_BYTES + ALPHA_BYTE] !== OPAQUE) return;
            if (NEIGHBOURS.some(([dx, dy]) => layer.inkAt(x + dx, y + dy) !== undefined)) this.set(index, mixedRgb(this.rgbAt(index), OUTLINE_RGB, SEAM_SHARE), OPAQUE);
        });
    }

    private eachPixel(visit: (x: number, y: number, index: number) => void): void {
        for (let y = 0; y < this.heightPx; y++) for (let x = 0; x < this.widthPx; x++) visit(x, y, y * this.widthPx + x);
    }

    private holds(x: number, y: number): boolean {
        return x >= 0 && y >= 0 && x < this.widthPx && y < this.heightPx;
    }

    private rgbAt(index: number): Color {
        const at = index * RGBA_BYTES;
        return Color.rgb(this.rgba[at], this.rgba[at + 1], this.rgba[at + 2]);
    }

    private set(index: number, rgb: Color, alpha: number): void {
        this.rgba.set([rgb >> RED_SHIFT & BYTE, rgb >> GREEN_SHIFT & BYTE, rgb & BYTE, alpha], index * RGBA_BYTES);
    }
}
