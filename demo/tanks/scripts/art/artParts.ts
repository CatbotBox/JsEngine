import type {ArtCanvas} from "./artCanvas";
import {centreOf, depthOf, distanceTo, reachOf} from "./artShapes";
import type {ArtShape} from "./artShapes";
import {Color} from "@jsengine/engine/rendering";
import {mixedRgb, scaledRgb} from "../look/pixelCanvas";

export interface ArtStripes {
    readonly periodUnits: number;
    readonly light: number;
    readonly across?: true;
    readonly rolling?: true;
}

export interface ArtPart {
    readonly shape: ArtShape;
    readonly rgb?: Color;
    readonly tone?: number;
    readonly mix?: number;
    readonly relief?: number;
    readonly stripes?: ArtStripes;
    readonly casts?: true;
    readonly soft?: number;
    readonly opacity?: number;
    readonly mirrored?: true;
    readonly slides?: true;
}

export interface ArtFrame {
    readonly x: number;
    readonly y: number;
    readonly turnRad: number;
    readonly tint: Color;
    readonly slideUnits?: number;
    readonly rollUnits?: number;
    readonly clipHalfUnits?: number;
    readonly smooth?: true;
}

const WHITE = Color.hex("#ffffff");
const WHOLE = 1;
const HALF = 0.5;
const NONE = 0;
const CAST_OPACITY = 0.3;
const SOFT_STEPS = 3;
const MIN_STRIPE_PIXELS = 2;
const MIN_BEVELLED_PIXELS = 1.4;
const LIT_SLOPE = 0.3;
const SLOPE_STEP_UNITS = 0.05;
const RIGHT = 1;
const LEFT = -1;

export const LIGHT_X = -0.55;
export const LIGHT_Y = -0.835;
export const PLAIN_FRAME: ArtFrame = {x: 0, y: 0, turnRad: 0, tint: WHITE};
export const SMOOTH_FRAME: ArtFrame = {...PLAIN_FRAME, smooth: true};

function partRgb(part: ArtPart, tint: Color): Color {
    const base = part.rgb ?? tint, toned = part.tone === undefined ? base : scaledRgb(base, part.tone);
    if (part.mix === undefined) return toned;
    return part.mix >= NONE ? mixedRgb(toned, WHITE, part.mix) : mixedRgb(toned, Color.BLACK, -part.mix);
}

function stripeLight(stripes: ArtStripes, x: number, y: number, rollUnits: number, pixelsPerUnit: number): number {
    const periodUnits = Math.max(MIN_STRIPE_PIXELS, Math.round(stripes.periodUnits * pixelsPerUnit)) / pixelsPerUnit;
    const along = (stripes.across === true ? y : x) + (stripes.rolling === true ? rollUnits : NONE);
    return along - Math.floor(along / periodUnits) * periodUnits < WHOLE / pixelsPerUnit ? stripes.light : WHOLE;
}

function edgeLight(shape: ArtShape, distance: number, x: number, y: number, side: number, cos: number, sin: number, relief: number): number {
    const slopeX = distanceTo(shape, x + SLOPE_STEP_UNITS, y) - distance, slopeY = (distanceTo(shape, x, y + SLOPE_STEP_UNITS) - distance) * side;
    const facing = ((slopeX * cos - slopeY * sin) * LIGHT_X + (slopeX * sin + slopeY * cos) * LIGHT_Y) / Math.max(Number.EPSILON, Math.sqrt(slopeX * slopeX + slopeY * slopeY));
    return facing > LIT_SLOPE ? WHOLE + relief : facing < -LIT_SLOPE ? WHOLE - relief : WHOLE;
}

function coverageAt(distance: number, soft: number, grow: number): number {
    if (soft <= NONE) return distance <= grow ? WHOLE : NONE;
    return Math.max(NONE, Math.min(WHOLE, Math.ceil((soft - distance) / (soft + soft) * SOFT_STEPS) / SOFT_STEPS));
}

function smoothCoverageAt(distance: number, soft: number, pixelsPerUnit: number): number {
    if (soft <= NONE) return Math.max(NONE, Math.min(WHOLE, HALF - distance * pixelsPerUnit));
    const inside = Math.max(NONE, Math.min(WHOLE, (soft - distance) / (soft + soft)));
    return inside * inside * (3 - inside * 2);
}

function paintSide(canvas: ArtCanvas, part: ArtPart, frame: ArtFrame, side: number, castPixels: number): void {
    const shape = part.shape, cos = Math.cos(frame.turnRad), sin = Math.sin(frame.turnRad), soft = part.soft ?? NONE, pixel = WHOLE / canvas.pixelsPerUnit;
    const slide = part.slides === true ? frame.slideUnits ?? NONE : NONE, centre = centreOf(shape), depth = depthOf(shape), grow = Math.max(NONE, pixel * HALF - depth), reach = reachOf(shape) + soft + grow + pixel;
    const offsetX = frame.x + castPixels * pixel, offsetY = frame.y + castPixels * pixel, localX = centre[0] - slide, localY = centre[1] * side;
    const middleX = offsetX + localX * cos - localY * sin, middleY = offsetY + localX * sin + localY * cos;
    const casting = castPixels > NONE, rgb = casting ? Color.BLACK : partRgb(part, frame.tint), opacity = casting ? CAST_OPACITY : part.opacity ?? WHOLE;
    const relief = casting || depth < MIN_BEVELLED_PIXELS * pixel ? NONE : part.relief ?? NONE, roll = frame.rollUnits ?? NONE, clip = frame.clipHalfUnits ?? Number.POSITIVE_INFINITY;
    const lastRow = canvas.rowAt(middleY + reach), lastColumn = canvas.columnAt(middleX + reach), firstColumn = canvas.columnAt(middleX - reach);
    for (let row = canvas.rowAt(middleY - reach); row < lastRow; row++) {
        const worldY = canvas.yUnitsAt(row) - offsetY;
        for (let column = firstColumn; column < lastColumn; column++) {
            const worldX = canvas.xUnitsAt(column) - offsetX;
            if (Math.abs(worldX) > clip || Math.abs(worldY) > clip) continue;
            const x = worldX * cos + worldY * sin + slide, y = (worldY * cos - worldX * sin) * side;
            const distance = distanceTo(shape, x, y), coverage = frame.smooth === true ? smoothCoverageAt(distance, soft, canvas.pixelsPerUnit) : coverageAt(distance, soft, grow);
            if (coverage <= NONE) continue;
            let light = relief !== NONE && -distance < pixel ? edgeLight(shape, distance, x, y, side, cos, sin, relief) : WHOLE;
            if (part.stripes !== undefined && !casting) light *= stripeLight(part.stripes, x, y, roll, canvas.pixelsPerUnit);
            canvas.blend(column, row, rgb, light, coverage * opacity);
        }
    }
}

function paintSides(canvas: ArtCanvas, part: ArtPart, frame: ArtFrame, castPixels: number): void {
    paintSide(canvas, part, frame, RIGHT, castPixels);
    if (part.mirrored === true) paintSide(canvas, part, frame, LEFT, castPixels);
}

export function paintParts(canvas: ArtCanvas, parts: readonly ArtPart[], frame: ArtFrame): void {
    for (const part of parts) {
        if (part.casts === true) paintSides(canvas, part, frame, WHOLE);
        paintSides(canvas, part, frame, NONE);
    }
}
