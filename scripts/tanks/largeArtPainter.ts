import type {ArtCanvas} from "../../demo/tanks/scripts/art/artCanvas";
import {LIGHT_X, LIGHT_Y} from "../../demo/tanks/scripts/art/artParts";
import type {ArtPart, ArtStripes} from "../../demo/tanks/scripts/art/artParts";
import {centreOf, distanceTo, reachOf} from "../../demo/tanks/scripts/art/artShapes";
import type {ArtShape} from "../../demo/tanks/scripts/art/artShapes";
import {mixedRgb, scaledRgb} from "../../demo/tanks/scripts/look/pixelCanvas";

export interface LargeFrame {
    readonly x: number;
    readonly y: number;
    readonly turnRad: number;
    readonly tint: number;
}

type LightAt = (distance: number, x: number, y: number) => number;

interface Layer {
    readonly rgb: number;
    readonly opacity: number;
    readonly growUnits: number;
    readonly lightAt: LightAt;
}

const WHITE = 0xffffff;
const BLACK = 0;
const HALF = 0.5;
const OPAQUE = 1;
const PLAIN_LIGHT = 1;
const RIGHT_SIDE = 1;
const LEFT_SIDE = -1;
const SLOPE_STEP_UNITS = 0.02;
const BEVEL_UNITS = 0.17;
const BEVEL_CONTRAST = 1.6;
const STRIPE_LINE_UNITS = 0.2;
const CAST_UNITS = 0.2;
const CAST_OPACITY = 0.32;

function clamp(value: number, from: number, to: number): number {
    return Math.max(from, Math.min(to, value));
}

function partRgb(part: ArtPart, tint: number): number {
    const toned = scaledRgb(part.rgb ?? tint, part.tone ?? PLAIN_LIGHT), mix = part.mix ?? 0;
    return mix >= 0 ? mixedRgb(toned, WHITE, mix) : mixedRgb(toned, BLACK, -mix);
}

function stripeLight(stripes: ArtStripes, x: number, y: number, pixelsPerUnit: number): number {
    const along = stripes.across === true ? y : x, inPeriod = along - Math.floor(along / stripes.periodUnits) * stripes.periodUnits;
    const fromLine = Math.abs(inPeriod - STRIPE_LINE_UNITS * HALF) - STRIPE_LINE_UNITS * HALF;
    return PLAIN_LIGHT + (stripes.light - PLAIN_LIGHT) * clamp(HALF - fromLine * pixelsPerUnit, 0, OPAQUE);
}

function bevelLight(shape: ArtShape, distance: number, x: number, y: number, side: number, {turnRad}: LargeFrame, relief: number): number {
    if (-distance > BEVEL_UNITS) return PLAIN_LIGHT;
    const slopeX = distanceTo(shape, x + SLOPE_STEP_UNITS, y) - distance, slopeY = (distanceTo(shape, x, y + SLOPE_STEP_UNITS) - distance) * side;
    const cos = Math.cos(turnRad), sin = Math.sin(turnRad), steepness = Math.max(Number.EPSILON, Math.hypot(slopeX, slopeY));
    const facing = ((slopeX * cos - slopeY * sin) * LIGHT_X + (slopeX * sin + slopeY * cos) * LIGHT_Y) / steepness;
    return PLAIN_LIGHT + relief * clamp(facing * BEVEL_CONTRAST, -PLAIN_LIGHT, PLAIN_LIGHT);
}

function paintLayer(canvas: ArtCanvas, shape: ArtShape, side: number, frame: LargeFrame, {rgb, opacity, growUnits, lightAt}: Layer): void {
    const cos = Math.cos(frame.turnRad), sin = Math.sin(frame.turnRad), pixel = PLAIN_LIGHT / canvas.pixelsPerUnit, reach = reachOf(shape) + growUnits + pixel;
    const [centreX, centreY] = centreOf(shape), middleX = frame.x + centreX * cos - centreY * side * sin, middleY = frame.y + centreX * sin + centreY * side * cos;
    const lastRow = canvas.rowAt(middleY + reach), firstColumn = canvas.columnAt(middleX - reach), lastColumn = canvas.columnAt(middleX + reach);
    for (let row = canvas.rowAt(middleY - reach); row < lastRow; row++) {
        const awayY = canvas.yUnitsAt(row) - frame.y;
        for (let column = firstColumn; column < lastColumn; column++) {
            const awayX = canvas.xUnitsAt(column) - frame.x, x = awayX * cos + awayY * sin, y = (awayY * cos - awayX * sin) * side;
            const distance = distanceTo(shape, x, y), coverage = clamp(HALF - (distance - growUnits) * canvas.pixelsPerUnit, 0, OPAQUE);
            if (coverage > 0) canvas.blend(column, row, rgb, lightAt(distance, x, y), coverage * opacity);
        }
    }
}

function sidesOf(part: ArtPart): readonly number[] {
    return part.mirrored === true ? [RIGHT_SIDE, LEFT_SIDE] : [RIGHT_SIDE];
}

function shiftedToCast(frame: LargeFrame): LargeFrame {
    return {...frame, x: frame.x + CAST_UNITS, y: frame.y + CAST_UNITS};
}

export function paintLargeParts(canvas: ArtCanvas, parts: readonly ArtPart[], frame: LargeFrame): void {
    for (const part of parts) {
        const {shape, stripes, relief = 0} = part;
        if (part.casts === true) for (const side of sidesOf(part)) paintLayer(canvas, shape, side, shiftedToCast(frame), {rgb: BLACK, opacity: CAST_OPACITY, growUnits: 0, lightAt: () => PLAIN_LIGHT});
        for (const side of sidesOf(part)) {
            paintLayer(canvas, shape, side, frame, {
                rgb: partRgb(part, frame.tint), opacity: part.opacity ?? OPAQUE, growUnits: 0,
                lightAt: (distance, x, y) => bevelLight(shape, distance, x, y, side, frame, relief) * (stripes === undefined ? PLAIN_LIGHT : stripeLight(stripes, x, y, canvas.pixelsPerUnit)),
            });
        }
    }
}

export function paintLargeOutline(canvas: ArtCanvas, parts: readonly ArtPart[], frame: LargeFrame, rgb: number, growUnits: number): void {
    for (const part of parts) {
        for (const side of sidesOf(part)) paintLayer(canvas, part.shape, side, frame, {rgb, opacity: OPAQUE, growUnits, lightAt: () => PLAIN_LIGHT});
    }
}
