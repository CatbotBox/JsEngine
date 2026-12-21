import {HALF} from "../../../engine/math/units";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import type {UiGpuTextureSource} from "../ui/uiGpuBatches";
import {UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_LINE} from "../ui/uiGpuInstances";
import {lineDisagreementsOf} from "./uiGpuLineLookAlike";
import {decodeUiGpuInstance, imageTexel} from "./uiGpuReferenceRaster";
import type {DecodedUiGpuInstance, UiGpuEdges, UiGpuInstanceWords} from "./uiGpuReferenceRaster";

export interface UiLookAlikeTolerance {
    readonly edgeBandPx: number;
    readonly channelThreshold: number;
    readonly roundingThreshold: number;
    readonly budgetFraction: number;
    readonly inkFraction: number;
    readonly inkFloor: number;
}

export const UI_LOOK_ALIKE_TOLERANCE: UiLookAlikeTolerance = {edgeBandPx: 2, channelThreshold: 48, roundingThreshold: 2, budgetFraction: 0.01, inkFraction: 0.15, inkFloor: 255};

export interface UiLookAlikeReport {
    readonly exactMismatches: number;
    readonly roundingPixels: number;
    readonly roundingDiffering: number;
    readonly largestRoundingDifference: number;
    readonly softPixels: number;
    readonly softDiffering: number;
    readonly softOverThreshold: number;
    readonly softBudget: number;
    readonly largestSoftDifference: number;
    readonly alike: boolean;
    readonly diff: Uint8Array;
}

export const UI_LOOK_ALIKE_SOFT = 1;
export const UI_LOOK_ALIKE_ROUNDING = 2;

const SOFT = UI_LOOK_ALIKE_SOFT;
const ROUNDING = UI_LOOK_ALIKE_ROUNDING;
const OPAQUE = 1;
const TRANSPARENT_TEXEL = 0;
const RED_BYTE = 0;
const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const ALPHA_BYTE = 3;
const CONTEXT_DIMMING = 4;
const NO_DIFFERENCE = 0;
const AGREES = 0;
const EXACT_FAILURE_RGB: readonly number[] = [CHANNEL_MAX, 0, 0];
const SOFT_FAILURE_RGB: readonly number[] = [CHANNEL_MAX, CHANNEL_MAX, 0];

function mark(mask: Uint8Array, value: number, widthPx: number, heightPx: number, left: number, top: number, right: number, bottom: number, clip: UiGpuEdges): void {
    const fromX = Math.max(0, left, clip.left), toX = Math.min(widthPx, right, clip.right);
    const fromY = Math.max(0, top, clip.top), toY = Math.min(heightPx, bottom, clip.bottom);
    for (let y = fromY; y < toY; y++) mask.fill(value, y * widthPx + fromX, y * widthPx + Math.max(fromX, toX));
}

function hasPartialTexel(texture: UiGpuTextureSource, instance: DecodedUiGpuInstance, x: number, y: number): boolean {
    const texel = imageTexel(x + HALF, y + HALF, instance.rect, instance.textureSize);
    const alpha = texture.rgba[(texel.y * texture.sizeX + texel.x) * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE];
    return alpha !== TRANSPARENT_TEXEL && alpha !== CHANNEL_MAX;
}

function markPartialTexels(mask: Uint8Array, widthPx: number, heightPx: number, instance: DecodedUiGpuInstance, texture: UiGpuTextureSource): void {
    const {rect, clip} = instance;
    const fromX = Math.max(0, rect.left, clip.left), toX = Math.min(widthPx, rect.right, clip.right);
    const fromY = Math.max(0, rect.top, clip.top), toY = Math.min(heightPx, rect.bottom, clip.bottom);
    for (let y = fromY; y < toY; y++) {
        for (let x = fromX; x < toX; x++) if (hasPartialTexel(texture, instance, x, y)) mask[y * widthPx + x] = ROUNDING;
    }
}

function markRounding(mask: Uint8Array, instances: UiGpuInstanceWords, widthPx: number, heightPx: number): void {
    for (let index = 0; index < instances.count; index++) {
        const instance = decodeUiGpuInstance(instances.words, index), texture = instances.textures[index], {rect, clip} = instance;
        if (instance.color.a < OPAQUE) mark(mask, ROUNDING, widthPx, heightPx, rect.left, rect.top, rect.right, rect.bottom, clip);
        else if (instance.kind === UI_GPU_IMAGE && texture !== undefined) markPartialTexels(mask, widthPx, heightPx, instance, texture);
    }
}

function markSoftLines(mask: Uint8Array, words: Uint32Array, count: number, widthPx: number, heightPx: number): void {
    const disagreements = lineDisagreementsOf(words, count, widthPx, heightPx);
    for (let pixel = 0; pixel < mask.length; pixel++) if (disagreements[pixel] !== AGREES) mask[pixel] = SOFT;
}

function markSoftCorners(mask: Uint8Array, words: Uint32Array, count: number, widthPx: number, heightPx: number, edgeBandPx: number): void {
    for (let index = 0; index < count; index++) {
        const instance = decodeUiGpuInstance(words, index);
        if (instance.kind === UI_GPU_FILL || instance.kind === UI_GPU_LINE || instance.outerRadiusPx <= 0) continue;
        const rect = instance.rect, reach = Math.ceil(instance.outerRadiusPx) + edgeBandPx;
        const bandClip = {left: instance.clip.left - edgeBandPx, top: instance.clip.top - edgeBandPx, right: instance.clip.right + edgeBandPx, bottom: instance.clip.bottom + edgeBandPx};
        for (const [x0, x1] of [[rect.left - edgeBandPx, rect.left + reach], [rect.right - reach, rect.right + edgeBandPx]]) {
            for (const [y0, y1] of [[rect.top - edgeBandPx, rect.top + reach], [rect.bottom - reach, rect.bottom + edgeBandPx]]) {
                mark(mask, SOFT, widthPx, heightPx, x0, y0, x1, y1, bandClip);
            }
        }
    }
}

export function lookAlikeMaskOf(instances: UiGpuInstanceWords, widthPx: number, heightPx: number, edgeBandPx: number): Uint8Array {
    const mask = new Uint8Array(widthPx * heightPx);
    markRounding(mask, instances, widthPx, heightPx);
    markSoftCorners(mask, instances.words, instances.count, widthPx, heightPx, edgeBandPx);
    markSoftLines(mask, instances.words, instances.count, widthPx, heightPx);
    return mask;
}

function largestChannelDifference(expected: ArrayLike<number>, actual: ArrayLike<number>, index: number): number {
    return Math.max(
        Math.abs(expected[index] - actual[index]),
        Math.abs(expected[index + GREEN_BYTE] - actual[index + GREEN_BYTE]),
        Math.abs(expected[index + BLUE_BYTE] - actual[index + BLUE_BYTE]),
    );
}

function paint(diff: Uint8Array, index: number, rgb: readonly number[]): void {
    for (let channel = RED_BYTE; channel < ALPHA_BYTE; channel++) diff[index + channel] = rgb[channel];
}

function paintContext(diff: Uint8Array, expected: ArrayLike<number>, index: number): void {
    for (let channel = RED_BYTE; channel < ALPHA_BYTE; channel++) diff[index + channel] = Math.floor(expected[index + channel] / CONTEXT_DIMMING);
    diff[index + ALPHA_BYTE] = CHANNEL_MAX;
}

export function compareLookAlike(
    expected: ArrayLike<number>, actual: ArrayLike<number>, widthPx: number, heightPx: number, mask: Uint8Array, tolerance: UiLookAlikeTolerance = UI_LOOK_ALIKE_TOLERANCE,
): UiLookAlikeReport {
    const diff = new Uint8Array(widthPx * heightPx * RGBA_BYTES_PER_PIXEL);
    let exactMismatches = 0, softPixels = 0, softDiffering = 0, softOverThreshold = 0, largestSoftDifference = NO_DIFFERENCE;
    let roundingPixels = 0, roundingDiffering = 0, largestRoundingDifference = NO_DIFFERENCE;
    for (let pixel = 0; pixel < widthPx * heightPx; pixel++) {
        const index = pixel * RGBA_BYTES_PER_PIXEL;
        const difference = largestChannelDifference(expected, actual, index);
        paintContext(diff, expected, index);
        const soft = mask[pixel] === SOFT, rounding = mask[pixel] === ROUNDING;
        if (soft) softPixels++;
        if (rounding) roundingPixels++;
        if (difference === NO_DIFFERENCE) continue;
        if (soft) {
            softDiffering++;
            largestSoftDifference = Math.max(largestSoftDifference, difference);
            if (difference <= tolerance.channelThreshold) continue;
            softOverThreshold++;
            paint(diff, index, SOFT_FAILURE_RGB);
            continue;
        }
        if (rounding) {
            roundingDiffering++;
            largestRoundingDifference = Math.max(largestRoundingDifference, difference);
            if (difference <= tolerance.roundingThreshold) continue;
        }
        exactMismatches++;
        paint(diff, index, EXACT_FAILURE_RGB);
    }
    const softBudget = Math.floor(tolerance.budgetFraction * widthPx * heightPx);
    return {
        exactMismatches, roundingPixels, roundingDiffering, largestRoundingDifference, softPixels, softDiffering, softOverThreshold, softBudget, largestSoftDifference,
        alike: exactMismatches === 0 && softOverThreshold <= softBudget,
        diff,
    };
}
