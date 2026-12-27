import type {Color, HexColorText} from "../../../src/engine/rendering";
import type {Shape} from "./shapes";

export interface Part {
    readonly shape: Shape;
    readonly tones: readonly HexColorText[];
    readonly bevelUnits?: number;
}

export interface ColoredPart extends Omit<Part, "tones"> {
    readonly tones: readonly Color[];
}

const COVERED_SAMPLES = 7;
const FLAT_PART_WEIGHT = 2;
const DEFAULT_BEVEL_UNITS = 1;
const GRADIENT_STEP_UNITS = 0.1;
const LIGHT = [-0.46, -0.66, 0.6] as const;
const TONE_LIMITS: readonly (readonly number[])[] = [[], [], [0.5], [0.42, 0.88]];

function toneOf(part: ColoredPart, x: number, y: number, cos: number, sin: number): Color {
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

export function dominantTone(parts: readonly ColoredPart[], samples: readonly (readonly [number, number])[], cos: number, sin: number): Color | undefined {
    const hits = new Map<ColoredPart, [number, number][]>();
    for (const [x, y] of samples) {
        const part = parts.findLast(candidate => candidate.shape(x, y) <= 0);
        if (part !== undefined) hits.set(part, [...hits.get(part) ?? [], [x, y]]);
    }
    const found = [...hits];
    if (found.reduce((sum, [, at]) => sum + at.length, 0) < COVERED_SAMPLES) return undefined;
    const weightOf = ([part, at]: readonly [ColoredPart, readonly unknown[]]): number => at.length * (part.tones.length === 1 ? FLAT_PART_WEIGHT : 1);
    const [part, at] = found.reduce((best, next) => weightOf(next) > weightOf(best) ? next : best);
    const middle = (axis: 0 | 1): number => at.reduce((sum, point) => sum + point[axis], 0) / at.length;
    return toneOf(part, middle(0), middle(1), cos, sin);
}
