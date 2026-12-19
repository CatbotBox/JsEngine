import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {UI_GPU_FILL} from "../ui/uiGpuInstances";
import {decodeUiGpuInstance} from "./uiGpuReferenceRaster";
import type {UiGpuEdges} from "./uiGpuReferenceRaster";

export interface UiLookAlikeTolerance {
    readonly edgeBandPx: number;
    readonly channelThreshold: number;
    readonly budgetFraction: number;
    readonly inkFraction: number;
    readonly inkFloor: number;
}

export const UI_LOOK_ALIKE_TOLERANCE: UiLookAlikeTolerance = {edgeBandPx: 2, channelThreshold: 48, budgetFraction: 0.01, inkFraction: 0.15, inkFloor: 255};

export interface UiLookAlikeReport {
    readonly exactMismatches: number;
    readonly softPixels: number;
    readonly softDiffering: number;
    readonly softOverThreshold: number;
    readonly softBudget: number;
    readonly largestSoftDifference: number;
    readonly alike: boolean;
    readonly diff: Uint8Array;
}

const SOFT = 1;
const RED_BYTE = 0;
const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const ALPHA_BYTE = 3;
const CONTEXT_DIMMING = 4;
const NO_DIFFERENCE = 0;
const EXACT_FAILURE_RGB: readonly number[] = [CHANNEL_MAX, 0, 0];
const SOFT_FAILURE_RGB: readonly number[] = [CHANNEL_MAX, CHANNEL_MAX, 0];

function markSoft(mask: Uint8Array, widthPx: number, heightPx: number, left: number, top: number, right: number, bottom: number, clip: UiGpuEdges): void {
    const fromX = Math.max(0, left, clip.left), toX = Math.min(widthPx, right, clip.right);
    const fromY = Math.max(0, top, clip.top), toY = Math.min(heightPx, bottom, clip.bottom);
    for (let y = fromY; y < toY; y++) mask.fill(SOFT, y * widthPx + fromX, y * widthPx + Math.max(fromX, toX));
}

export function softCornerMaskOf(words: Uint32Array, count: number, widthPx: number, heightPx: number, edgeBandPx: number): Uint8Array {
    const mask = new Uint8Array(widthPx * heightPx);
    for (let index = 0; index < count; index++) {
        const instance = decodeUiGpuInstance(words, index);
        if (instance.kind === UI_GPU_FILL || instance.outerRadiusPx <= 0) continue;
        const rect = instance.rect, reach = Math.ceil(instance.outerRadiusPx) + edgeBandPx;
        const bandClip = {left: instance.clip.left - edgeBandPx, top: instance.clip.top - edgeBandPx, right: instance.clip.right + edgeBandPx, bottom: instance.clip.bottom + edgeBandPx};
        for (const [x0, x1] of [[rect.left - edgeBandPx, rect.left + reach], [rect.right - reach, rect.right + edgeBandPx]]) {
            for (const [y0, y1] of [[rect.top - edgeBandPx, rect.top + reach], [rect.bottom - reach, rect.bottom + edgeBandPx]]) {
                markSoft(mask, widthPx, heightPx, x0, y0, x1, y1, bandClip);
            }
        }
    }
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
    expected: ArrayLike<number>, actual: ArrayLike<number>, widthPx: number, heightPx: number, softMask: Uint8Array, tolerance: UiLookAlikeTolerance = UI_LOOK_ALIKE_TOLERANCE,
): UiLookAlikeReport {
    const diff = new Uint8Array(widthPx * heightPx * RGBA_BYTES_PER_PIXEL);
    let exactMismatches = 0, softPixels = 0, softDiffering = 0, softOverThreshold = 0, largestSoftDifference = NO_DIFFERENCE;
    for (let pixel = 0; pixel < widthPx * heightPx; pixel++) {
        const index = pixel * RGBA_BYTES_PER_PIXEL;
        const difference = largestChannelDifference(expected, actual, index);
        paintContext(diff, expected, index);
        const soft = softMask[pixel] === SOFT;
        if (soft) softPixels++;
        if (difference === NO_DIFFERENCE) continue;
        if (!soft) {
            exactMismatches++;
            paint(diff, index, EXACT_FAILURE_RGB);
            continue;
        }
        softDiffering++;
        largestSoftDifference = Math.max(largestSoftDifference, difference);
        if (difference <= tolerance.channelThreshold) continue;
        softOverThreshold++;
        paint(diff, index, SOFT_FAILURE_RGB);
    }
    const softBudget = Math.floor(tolerance.budgetFraction * widthPx * heightPx);
    return {
        exactMismatches, softPixels, softDiffering, softOverThreshold, softBudget, largestSoftDifference,
        alike: exactMismatches === 0 && softOverThreshold <= softBudget,
        diff,
    };
}
