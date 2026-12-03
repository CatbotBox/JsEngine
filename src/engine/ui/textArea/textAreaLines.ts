import {boundaryNearUnits, offsetsWidth} from "../text/glyphOffsets";
import type {UiTextMetrics} from "../text/textMetrics";

export const LINE_FEED = 0x0a;

const FIRST_LINE = 0;

export function storeLineStarts(codePoints: readonly number[], starts: number[]): number[] {
    starts.length = 0;
    starts.push(0);
    for (let i = 0; i < codePoints.length; i++) {
        if (codePoints[i] === LINE_FEED) starts.push(i + 1);
    }
    return starts;
}

export function lineEndOf(codePoints: readonly number[], starts: readonly number[], line: number): number {
    return line + 1 < starts.length ? starts[line + 1] - 1 : codePoints.length;
}

export function lineOfIndex(starts: readonly number[], index: number): number {
    let low = FIRST_LINE, high = starts.length - 1;
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (starts[middle] <= index) low = middle;
        else high = middle - 1;
    }
    return low;
}

export function storeLineOffsets(codePoints: readonly number[], start: number, end: number, metrics: UiTextMetrics, out: number[]): number[] {
    out.length = end - start + 1;
    out[0] = 0;
    for (let i = start; i < end; i++) out[i - start + 1] = out[i - start] + metrics.advanceOf(codePoints[i]);
    return out;
}

export function unitsBeforeIndex(codePoints: readonly number[], lineStart: number, index: number, metrics: UiTextMetrics): number {
    let units = 0;
    for (let i = lineStart; i < index; i++) units += metrics.advanceOf(codePoints[i]);
    return units;
}

export function widestLineUnits(codePoints: readonly number[], starts: readonly number[], metrics: UiTextMetrics): number {
    let widest = 0;
    for (let line = FIRST_LINE; line < starts.length; line++) {
        const end = lineEndOf(codePoints, starts, line);
        widest = Math.max(widest, unitsBeforeIndex(codePoints, starts[line], end, metrics));
    }
    return widest;
}

export function indexNearUnitsOnLine(codePoints: readonly number[], starts: readonly number[], line: number, units: number, metrics: UiTextMetrics, scratch: number[]): number {
    const start = starts[line];
    const offsets = storeLineOffsets(codePoints, start, lineEndOf(codePoints, starts, line), metrics, scratch);
    return start + boundaryNearUnits(offsets, units);
}

export function lineWidthOnLine(codePoints: readonly number[], starts: readonly number[], line: number, metrics: UiTextMetrics, scratch: number[]): number {
    return offsetsWidth(storeLineOffsets(codePoints, starts[line], lineEndOf(codePoints, starts, line), metrics, scratch));
}

export function verticalMoveTarget(codePoints: readonly number[], starts: readonly number[], caret: number, goalUnits: number, lineDelta: number, metrics: UiTextMetrics, scratch: number[]): number {
    const target = lineOfIndex(starts, caret) + lineDelta;
    if (target < FIRST_LINE) return 0;
    if (target >= starts.length) return codePoints.length;
    return indexNearUnitsOnLine(codePoints, starts, target, goalUnits, metrics, scratch);
}

export function clampedLine(starts: readonly number[], line: number): number {
    return Math.max(FIRST_LINE, Math.min(line, starts.length - 1));
}
