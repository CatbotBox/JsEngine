import {Color} from "../../../src/engine/rendering";
import type {HexColorText} from "../../../src/engine/rendering";
import {dominantTone} from "./shading";
import type {ColoredPart, Part} from "./shading";

export interface Picture {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly rgba: Uint8Array;
}

export interface PaintOptions {
    readonly sizeUnits: number;
    readonly headingRad: number;
    readonly outlineRgb: HexColorText;
}

export type ColorAt = (x: number, y: number) => Color | undefined;

export const PIXELS_PER_UNIT = 3;
export const RGBA_BYTES = 4;
const OPAQUE = 255;
const HALF = 0.5;
const SAMPLES_PER_AXIS = 4;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function setPixel(picture: Picture, index: number, rgb: Color): void {
    picture.rgba.set([rgb >> 16 & 0xff, rgb >> 8 & 0xff, rgb & 0xff, OPAQUE], index * RGBA_BYTES);
}

function drawOutline(picture: Picture, rgb: Color): void {
    const {widthPx, heightPx, rgba} = picture, solid = Uint8Array.from({length: widthPx * heightPx}, (_, i) => rgba[i * RGBA_BYTES + 3]);
    for (let y = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++) {
        const index = y * widthPx + x;
        if (solid[index] !== 0) continue;
        const touches = NEIGHBOURS.some(([dx, dy]) => x + dx >= 0 && x + dx < widthPx && y + dy >= 0 && y + dy < heightPx && solid[index + dy * widthPx + dx] !== 0);
        if (touches) setPixel(picture, index, rgb);
    }
}

function blankPicture(widthUnits: number, heightUnits: number): Picture {
    const widthPx = Math.round(widthUnits * PIXELS_PER_UNIT), heightPx = Math.round(heightUnits * PIXELS_PER_UNIT);
    return {widthPx, heightPx, rgba: new Uint8Array(widthPx * heightPx * RGBA_BYTES)};
}

export function paintParts(parts: readonly Part[], {sizeUnits, headingRad, outlineRgb}: PaintOptions): Picture {
    const coloredParts = parts.map((part): ColoredPart => ({...part, tones: part.tones.map(Color.hex)}));
    const picture = blankPicture(sizeUnits, sizeUnits), {widthPx, heightPx} = picture, cos = Math.cos(headingRad), sin = Math.sin(headingRad);
    for (let py = 0; py < heightPx; py++) for (let px = 0; px < widthPx; px++) {
        const samples = Array.from({length: SAMPLES_PER_AXIS * SAMPLES_PER_AXIS}, (_, s): readonly [number, number] => {
            const x = (px + (s % SAMPLES_PER_AXIS + HALF) / SAMPLES_PER_AXIS - widthPx * HALF) / PIXELS_PER_UNIT;
            const y = (py + (Math.floor(s / SAMPLES_PER_AXIS) + HALF) / SAMPLES_PER_AXIS - heightPx * HALF) / PIXELS_PER_UNIT;
            return [x * cos + y * sin, y * cos - x * sin];
        });
        const rgb = dominantTone(coloredParts, samples, cos, sin);
        if (rgb !== undefined) setPixel(picture, py * widthPx + px, rgb);
    }
    drawOutline(picture, Color.hex(outlineRgb));
    return picture;
}

export function paintColors(widthUnits: number, heightUnits: number, headingRad: number, colorAt: ColorAt): Picture {
    const picture = blankPicture(widthUnits, heightUnits), {widthPx, heightPx} = picture, cos = Math.cos(headingRad), sin = Math.sin(headingRad);
    for (let py = 0; py < heightPx; py++) for (let px = 0; px < widthPx; px++) {
        const x = (px + HALF - widthPx * HALF) / PIXELS_PER_UNIT, y = (py + HALF - heightPx * HALF) / PIXELS_PER_UNIT;
        const rgb = colorAt(x * cos + y * sin, y * cos - x * sin);
        if (rgb !== undefined) setPixel(picture, py * widthPx + px, rgb);
    }
    return picture;
}
