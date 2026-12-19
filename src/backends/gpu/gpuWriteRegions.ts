export interface GpuWriteRegion {
    readonly resource: string;
    readonly aspect: string;
    readonly box: readonly number[];
}

const BOX_AXES = 3;
const AXIS_BOUNDS = 2;

export function regionsOverlap(first: GpuWriteRegion, second: GpuWriteRegion): boolean {
    if (first.resource !== second.resource) return false;
    for (let axis = 0; axis < BOX_AXES; axis++) {
        const start = axis * AXIS_BOUNDS, end = start + 1;
        if (first.box[start] >= second.box[end] || second.box[start] >= first.box[end]) return false;
    }
    return true;
}

export function regionCovers(outer: GpuWriteRegion, inner: GpuWriteRegion): boolean {
    if (outer.resource !== inner.resource || outer.aspect !== inner.aspect) return false;
    for (let axis = 0; axis < BOX_AXES; axis++) {
        const start = axis * AXIS_BOUNDS, end = start + 1;
        if (inner.box[start] < outer.box[start] || inner.box[end] > outer.box[end]) return false;
    }
    return true;
}
