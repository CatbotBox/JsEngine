import type {UiTextMetrics} from "./textMetrics";
import {HALF} from "../../math/units";

export function glyphOffsets(codePoints: readonly number[], metrics: UiTextMetrics, out: number[]): number[] {
    out.length = codePoints.length + 1;
    out[0] = 0;
    for (let i = 0; i < codePoints.length; i++) out[i + 1] = out[i] + metrics.advanceOf(codePoints[i]);
    return out;
}

export function offsetsWidth(offsets: readonly number[]): number {
    return offsets[offsets.length - 1];
}

export function boundaryNearUnits(offsets: readonly number[], units: number): number {
    const count = offsets.length - 1;
    for (let i = 0; i < count; i++) {
        if (units < (offsets[i] + offsets[i + 1]) * HALF) return i;
    }
    return count;
}

export function glyphIndexAtUnits(offsets: readonly number[], units: number): number {
    const count = offsets.length - 1;
    for (let i = 0; i < count; i++) {
        if (units < offsets[i + 1]) return i;
    }
    return count - 1;
}
