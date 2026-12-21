import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {UI_GPU_GLYPH} from "../ui/uiGpuInstances";
import {UI_LOOK_ALIKE_TOLERANCE} from "./uiGpuLookAlike";
import type {UiLookAlikeTolerance} from "./uiGpuLookAlike";
import {decodeUiGpuInstance, shownCellOf} from "./uiGpuReferenceRaster";
import type {UiGpuEdges} from "./uiGpuReferenceRaster";

export interface UiInkReport {
    readonly inkCells: number;
    readonly inkMismatches: number;
    readonly largestInkFraction: number;
}

const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const RED_LUMINANCE = 0.2126;
const GREEN_LUMINANCE = 0.7152;
const BLUE_LUMINANCE = 0.0722;
const NO_INK = 0;
const COUNTED = 0;

export function glyphCellsOf(words: Uint32Array, count: number, widthPx: number, heightPx: number): UiGpuEdges[] {
    const cells: UiGpuEdges[] = [];
    for (let index = 0; index < count; index++) {
        const instance = decodeUiGpuInstance(words, index);
        if (instance.kind === UI_GPU_GLYPH) cells.push(shownCellOf(instance, widthPx, heightPx));
    }
    return cells;
}

function luminanceAt(rgba: ArrayLike<number>, index: number): number {
    return RED_LUMINANCE * rgba[index] + GREEN_LUMINANCE * rgba[index + GREEN_BYTE] + BLUE_LUMINANCE * rgba[index + BLUE_BYTE];
}

function inkOf(rgba: ArrayLike<number>, background: ArrayLike<number>, cell: UiGpuEdges, widthPx: number, ignoredPixelsOrNone: Uint8Array | undefined): number {
    let ink = NO_INK;
    for (let y = cell.top; y < cell.bottom; y++) {
        for (let x = cell.left; x < cell.right; x++) {
            if (ignoredPixelsOrNone !== undefined && ignoredPixelsOrNone[y * widthPx + x] !== COUNTED) continue;
            const index = (y * widthPx + x) * RGBA_BYTES_PER_PIXEL;
            ink += Math.abs(luminanceAt(rgba, index) - luminanceAt(background, index));
        }
    }
    return ink;
}

export function compareInk(
    expected: ArrayLike<number>, actual: ArrayLike<number>, background: ArrayLike<number>, cells: readonly UiGpuEdges[], widthPx: number,
    ignoredPixelsOrNone?: Uint8Array, tolerance: UiLookAlikeTolerance = UI_LOOK_ALIKE_TOLERANCE,
): UiInkReport {
    let inkMismatches = 0, largestInkFraction = NO_INK;
    for (const cell of cells) {
        const expectedInk = inkOf(expected, background, cell, widthPx, ignoredPixelsOrNone), actualInk = inkOf(actual, background, cell, widthPx, ignoredPixelsOrNone);
        const largerInk = Math.max(expectedInk, actualInk);
        if (largerInk < tolerance.inkFloor) continue;
        const fraction = Math.abs(expectedInk - actualInk) / largerInk;
        largestInkFraction = Math.max(largestInkFraction, fraction);
        if (fraction > tolerance.inkFraction) inkMismatches++;
    }
    return {inkCells: cells.length, inkMismatches, largestInkFraction};
}
