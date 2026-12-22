import type {Shape} from "./shapes";

export interface Part {
    readonly shape: Shape;
    readonly rgb: number;
    readonly bevelUnits: number;
    readonly glows?: boolean;
}

export interface Picture {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly rgba: Uint8Array;
}

export interface PaintOptions {
    readonly widthUnits: number;
    readonly heightUnits: number;
    readonly headingRad: number;
}

export const PIXELS_PER_UNIT = 4;
export const RGBA_BYTES = 4;
export const OPAQUE = 255;
const SAMPLES_PER_AXIS = 4;
const COVERED_FRACTION = 0.45;
const GRADIENT_STEP_UNITS = 0.06;
const LIGHT = [-0.42, -0.62, 0.66] as const;
const AMBIENT = 0.36;
const DIFFUSE = 0.92;
const SHADE_STEPS = 7;
const COLOR_STEP = 12;
const RIM_POWER = 3;
const RIM_STRENGTH = 0.22;
const OUTLINE_RGB = 0x05060f;
const OUTLINE_ALPHA = 225;
const HALF = 0.5;
const EMPTY_REACH_UNITS = 1.5 / PIXELS_PER_UNIT;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

export function channelsOf(rgb: number): readonly [number, number, number] {
    return [rgb >> 16 & 0xff, rgb >> 8 & 0xff, rgb & 0xff];
}

function shadeOf(part: Part, x: number, y: number, cos: number, sin: number): number {
    if (part.glows === true) return 1;
    const height = (px: number, py: number): number => {
        const inside = Math.min(1, Math.max(0, -part.shape(px, py) / part.bevelUnits));
        return Math.sqrt(1 - (1 - inside) * (1 - inside)) * part.bevelUnits;
    };
    const slopeX = (height(x + GRADIENT_STEP_UNITS, y) - height(x - GRADIENT_STEP_UNITS, y)) / (2 * GRADIENT_STEP_UNITS);
    const slopeY = (height(x, y + GRADIENT_STEP_UNITS) - height(x, y - GRADIENT_STEP_UNITS)) / (2 * GRADIENT_STEP_UNITS);
    const normalX = -(slopeX * cos - slopeY * sin), normalY = -(slopeX * sin + slopeY * cos), length = Math.hypot(normalX, normalY, 1);
    const lit = Math.max(0, (normalX * LIGHT[0] + normalY * LIGHT[1] + LIGHT[2]) / length);
    return AMBIENT + DIFFUSE * lit + RIM_STRENGTH * Math.pow(lit, RIM_POWER);
}

function steppedShade(shade: number): number {
    return Math.round(shade * SHADE_STEPS) / SHADE_STEPS;
}

function shadedChannel(channel: number, shade: number): number {
    return shade <= 1 ? channel * shade : channel + (OPAQUE - channel) * Math.min(1, shade - 1);
}

function outline(picture: Picture): void {
    const {widthPx, heightPx, rgba} = picture, solid = Uint8Array.from({length: widthPx * heightPx}, (_, i) => rgba[i * RGBA_BYTES + 3]);
    for (let y = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++) {
        const index = y * widthPx + x;
        if (solid[index] !== 0) continue;
        const touches = NEIGHBOURS.some(([dx, dy]) => x + dx >= 0 && x + dx < widthPx && y + dy >= 0 && y + dy < heightPx && solid[index + dy * widthPx + dx] !== 0);
        if (touches) rgba.set([...channelsOf(OUTLINE_RGB), OUTLINE_ALPHA], index * RGBA_BYTES);
    }
}

export function paint(parts: readonly Part[], options: PaintOptions): Picture {
    const widthPx = Math.round(options.widthUnits * PIXELS_PER_UNIT), heightPx = Math.round(options.heightUnits * PIXELS_PER_UNIT);
    const rgba = new Uint8Array(widthPx * heightPx * RGBA_BYTES), cos = Math.cos(options.headingRad), sin = Math.sin(options.headingRad);
    const localOf = (px: number, py: number): readonly [number, number] => {
        const x = px / PIXELS_PER_UNIT - options.widthUnits * HALF, y = py / PIXELS_PER_UNIT - options.heightUnits * HALF;
        return [x * cos + y * sin, y * cos - x * sin];
    };
    for (let py = 0; py < heightPx; py++) for (let px = 0; px < widthPx; px++) {
        const [centreX, centreY] = localOf(px + HALF, py + HALF), nearby = parts.filter(part => part.shape(centreX, centreY) <= EMPTY_REACH_UNITS);
        if (nearby.length === 0) continue;
        const sum = [0, 0, 0];
        let covered = 0;
        for (let s = 0; s < SAMPLES_PER_AXIS * SAMPLES_PER_AXIS; s++) {
            const [x, y] = localOf(px + (s % SAMPLES_PER_AXIS + HALF) / SAMPLES_PER_AXIS, py + (Math.floor(s / SAMPLES_PER_AXIS) + HALF) / SAMPLES_PER_AXIS);
            const part = nearby.findLast(candidate => candidate.shape(x, y) <= 0);
            if (part === undefined) continue;
            covered++;
            const shade = steppedShade(shadeOf(part, x, y, cos, sin));
            channelsOf(part.rgb).forEach((channel, i) => sum[i] += shadedChannel(channel, shade));
        }
        if (covered < COVERED_FRACTION * SAMPLES_PER_AXIS * SAMPLES_PER_AXIS) continue;
        rgba.set([...sum.map(channel => Math.min(OPAQUE, Math.round(channel / covered / COLOR_STEP) * COLOR_STEP)), OPAQUE], (py * widthPx + px) * RGBA_BYTES);
    }
    const picture = {widthPx, heightPx, rgba};
    outline(picture);
    return picture;
}
