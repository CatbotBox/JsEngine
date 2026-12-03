import {distributedLengths, splitSpans} from "./dockGeometry";
import type {DockSpan} from "./dockGeometry";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

const WHOLE = 1;
const NO_MINIMUM = 0;
const ORIGIN = 0;

const NO_SHARE = 0;
const NO_LENGTH = 0;

function isUsableShare(size: number): boolean {
    return Number.isFinite(size) && size >= NO_SHARE;
}

function isUsableMinimum(minimum: number | undefined): minimum is number {
    return minimum !== undefined && Number.isFinite(minimum) && minimum > NO_MINIMUM;
}

export function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

export function splitShares(sizes: readonly number[], count: number): number[] {
    if (sizes.length === count && sizes.every(isUsableShare) && sizes.some(size => size > NO_SHARE)) return [...sizes];
    return new Array<number>(count).fill(WHOLE / count);
}

export function splitMinimums(minimums: readonly number[], count: number): number[] {
    return Array.from({length: count}, (_, index) => isUsableMinimum(minimums[index]) ? minimums[index] : NO_MINIMUM);
}

export function splitLengths(shares: readonly number[], minimums: readonly number[], inner: number, thickness: number): number[] {
    const count = shares.length;
    if (count === 0) return [];
    const lengths = splitSpans(ORIGIN, distributedLengths(shares, minimums, inner - thickness * (count - 1)), thickness).map(span => span.end - span.start);
    const last = count - 1;
    let earlier = NO_LENGTH;
    for (let index = 0; index < last; index++) earlier += lengths[index];
    lengths[last] = Math.max(NO_LENGTH, inner - thickness * last - earlier);
    return lengths;
}

export function splitterIndexAt(position: number, spans: readonly DockSpan[]): number {
    for (let index = 0; index + 1 < spans.length; index++) {
        if (position >= spans[index].end && position < spans[index + 1].start) return index;
    }
    return NO_ROW_INDEX;
}
