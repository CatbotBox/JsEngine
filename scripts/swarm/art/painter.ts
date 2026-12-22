import type {Shape} from "./shapes";

export interface Part {
    readonly shape: Shape;
    readonly tones: readonly number[];
    readonly bevelUnits?: number;
}

export interface Picture {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly rgba: Uint8Array;
}

export interface PaintOptions {
    readonly sizeUnits: number;
    readonly headingRad: number;
    readonly outlineRgb: number;
}

export type ColorAt = (x: number, y: number) => number | undefined;

export const PIXELS_PER_UNIT = 3;
export const RGBA_BYTES = 4;
const OPAQUE = 255;
const HALF = 0.5;
const SAMPLES_PER_AXIS = 4;
const COVERED_SAMPLES = 7;
const FLAT_PART_WEIGHT = 2;
const DEFAULT_BEVEL_UNITS = 1;
const GRADIENT_STEP_UNITS = 0.1;
const LIGHT = [-0.46, -0.66, 0.6] as const;
const TONE_LIMITS: readonly (readonly number[])[] = [[], [], [0.5], [0.42, 0.88]];
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function toneOf(part: Part, x: number, y: number, cos: number, sin: number): number {
    if (part.tones.length === 1) return part.tones[0];
    const bevel = part.bevelUnits ?? DEFAULT_BEVEL_UNITS;
    const height = (px: number, py: number): number => {
        const inside = Math.min(1, Math.max(0, -part.shape(px, py) / bevel));
        return Math.sqrt(1 - (1 - inside) * (1 - inside)) * bevel;
    };
    const slopeX = (height(x + GRADIENT_STEP_UNITS, y) - height(x - GRADIENT_STEP_UNITS, y)) / (2 * GRADIENT_STEP_UNITS);
    const slopeY = (height(x, y + GRADIENT_STEP_UNITS) - height(x, y - GRADIENT_STEP_UNITS)) / (2 * GRADIENT_STEP_UNITS);
    const normalX = -(slopeX * cos - slopeY * sin), normalY = -(slopeX * sin + slopeY * cos);
    const lit = (normalX * LIGHT[0] + normalY * LIGHT[1] + LIGHT[2]) / Math.hypot(normalX, normalY, 1);
    return part.tones[TONE_LIMITS[part.tones.length].filter(limit => lit > limit).length];
}

function dominantTone(parts: readonly Part[], samples: readonly (readonly [number, number])[], cos: number, sin: number): number | undefined {
    const hits = new Map<Part, [number, number][]>();
    for (const [x, y] of samples) {
        const part = parts.findLast(candidate => candidate.shape(x, y) <= 0);
        if (part !== undefined) hits.set(part, [...hits.get(part) ?? [], [x, y]]);
    }
    const found = [...hits];
    if (found.reduce((sum, [, at]) => sum + at.length, 0) < COVERED_SAMPLES) return undefined;
    const weightOf = ([part, at]: readonly [Part, readonly unknown[]]): number => at.length * (part.tones.length === 1 ? FLAT_PART_WEIGHT : 1);
    const [part, at] = found.reduce((best, next) => weightOf(next) > weightOf(best) ? next : best);
    const middle = (axis: 0 | 1): number => at.reduce((sum, point) => sum + point[axis], 0) / at.length;
    return toneOf(part, middle(0), middle(1), cos, sin);
}

function setPixel(picture: Picture, index: number, rgb: number): void {
    picture.rgba.set([rgb >> 16 & 0xff, rgb >> 8 & 0xff, rgb & 0xff, OPAQUE], index * RGBA_BYTES);
}

function drawOutline(picture: Picture, rgb: number): void {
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
    const picture = blankPicture(sizeUnits, sizeUnits), {widthPx, heightPx} = picture, cos = Math.cos(headingRad), sin = Math.sin(headingRad);
    for (let py = 0; py < heightPx; py++) for (let px = 0; px < widthPx; px++) {
        const samples = Array.from({length: SAMPLES_PER_AXIS * SAMPLES_PER_AXIS}, (_, s): readonly [number, number] => {
            const x = (px + (s % SAMPLES_PER_AXIS + HALF) / SAMPLES_PER_AXIS - widthPx * HALF) / PIXELS_PER_UNIT;
            const y = (py + (Math.floor(s / SAMPLES_PER_AXIS) + HALF) / SAMPLES_PER_AXIS - heightPx * HALF) / PIXELS_PER_UNIT;
            return [x * cos + y * sin, y * cos - x * sin];
        });
        const rgb = dominantTone(parts, samples, cos, sin);
        if (rgb !== undefined) setPixel(picture, py * widthPx + px, rgb);
    }
    drawOutline(picture, outlineRgb);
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
