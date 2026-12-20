import {HALF} from "../../../engine/math/units";
import {UiLineWalk} from "../../../engine/ui/lines/uiLineWalk";
import {uiLineBrushBeforePx} from "../../pixels/uiLineBrush";
import {UI_GPU_LINE} from "../ui/uiGpuInstances";
import {uiLineBrushCentrePx} from "../ui/uiLinesGpuEncoder";
import {capsuleCoverage, decodedRgbOf, decodeUiGpuInstance, shownCellOf} from "./uiGpuReferenceRaster";
import type {DecodedUiGpuInstance, UiGpuEdges} from "./uiGpuReferenceRaster";

const PAINTED = 1;
const DISAGREES = 1;
const NO_COVERAGE = 0;
const FULL_COVERAGE = 1;

function isEmpty(cell: UiGpuEdges): boolean {
    return cell.left >= cell.right || cell.top >= cell.bottom;
}

function paintedByPixelsBrush(instance: DecodedUiGpuInstance, shown: UiGpuEdges): Uint8Array {
    const {lineEnds, thicknessPx} = instance, widthPx = shown.right - shown.left;
    const painted = new Uint8Array(widthPx * (shown.bottom - shown.top));
    const centrePx = uiLineBrushCentrePx(thicknessPx), beforePx = uiLineBrushBeforePx(thicknessPx), afterPx = thicknessPx - beforePx;
    const walk = new UiLineWalk().begin(lineEnds.startX - centrePx, lineEnds.startY - centrePx, lineEnds.endX - centrePx, lineEnds.endY - centrePx);
    while (walk.next()) {
        const left = Math.max(shown.left, walk.x - beforePx), right = Math.min(shown.right, walk.x + afterPx);
        const top = Math.max(shown.top, walk.y - beforePx), bottom = Math.min(shown.bottom, walk.y + afterPx);
        for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) painted[(y - shown.top) * widthPx + x - shown.left] = PAINTED;
    }
    return painted;
}

export function markLineDisagreements(mask: Uint8Array, value: number, instance: DecodedUiGpuInstance, widthPx: number, heightPx: number): void {
    const shown = shownCellOf(instance, widthPx, heightPx);
    if (isEmpty(shown)) return;
    const painted = paintedByPixelsBrush(instance, shown), shownWidthPx = shown.right - shown.left;
    for (let y = shown.top; y < shown.bottom; y++) {
        for (let x = shown.left; x < shown.right; x++) {
            const coverage = capsuleCoverage(x + HALF, y + HALF, instance.lineEnds, instance.lineWidthPx);
            const agrees = painted[(y - shown.top) * shownWidthPx + x - shown.left] === PAINTED ? coverage === FULL_COVERAGE : coverage === NO_COVERAGE;
            if (!agrees) mask[y * widthPx + x] = value;
        }
    }
}

export function lineDisagreementsOf(words: Uint32Array, count: number, widthPx: number, heightPx: number): Uint8Array {
    const disagreements = new Uint8Array(widthPx * heightPx);
    for (let index = 0; index < count; index++) {
        const instance = decodeUiGpuInstance(words, index);
        if (instance.kind === UI_GPU_LINE) markLineDisagreements(disagreements, DISAGREES, instance, widthPx, heightPx);
    }
    return disagreements;
}

function continuesWire(previous: DecodedUiGpuInstance, next: DecodedUiGpuInstance): boolean {
    return next.lineEnds.startX === previous.lineEnds.endX && next.lineEnds.startY === previous.lineEnds.endY
        && next.thicknessPx === previous.thicknessPx && decodedRgbOf(next.color) === decodedRgbOf(previous.color);
}

function joined(cell: UiGpuEdges, other: UiGpuEdges): UiGpuEdges {
    if (isEmpty(other)) return cell;
    if (isEmpty(cell)) return other;
    return {left: Math.min(cell.left, other.left), top: Math.min(cell.top, other.top), right: Math.max(cell.right, other.right), bottom: Math.max(cell.bottom, other.bottom)};
}

export function wireRunsOf(words: Uint32Array, count: number): number[][] {
    const runs: number[][] = [];
    let previousOrNone: DecodedUiGpuInstance | undefined;
    for (let index = 0; index < count; index++) {
        const instance = decodeUiGpuInstance(words, index);
        if (instance.kind !== UI_GPU_LINE) {
            previousOrNone = undefined;
            continue;
        }
        if (previousOrNone !== undefined && continuesWire(previousOrNone, instance)) runs[runs.length - 1].push(index);
        else runs.push([index]);
        previousOrNone = instance;
    }
    return runs;
}

function isSlanted({lineEnds}: DecodedUiGpuInstance): boolean {
    return lineEnds.startX !== lineEnds.endX && lineEnds.startY !== lineEnds.endY;
}

export function slantedWireRunsOf(words: Uint32Array, count: number): number[][] {
    return wireRunsOf(words, count).filter(run => run.some(index => isSlanted(decodeUiGpuInstance(words, index))));
}

export function slantedWireCellsOf(words: Uint32Array, count: number, widthPx: number, heightPx: number): UiGpuEdges[] {
    return slantedWireRunsOf(words, count).map(run => run.reduce<UiGpuEdges>((cell, index) => joined(cell, shownCellOf(decodeUiGpuInstance(words, index), widthPx, heightPx)), {left: 0, top: 0, right: 0, bottom: 0}))
        .filter(cell => !isEmpty(cell));
}
