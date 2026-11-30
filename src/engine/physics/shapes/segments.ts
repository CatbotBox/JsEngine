import {alongAxis, axisOffset, BOX_AXES, halfExtent} from "../contacts/boxAxes";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z} from "./box";
import {CAPSULE_AXIS, CAPSULE_HALF} from "./capsule";

export const OWN_PARAMETER = 0, OTHER_PARAMETER = 1;
export const PARAMETER_PAIR = 2;

const PARALLEL_SINE_SQUARED = 1e-12;
const MIDDLE = 0;
const HALF = 0.5;
const SEGMENT_ENDS = 2, CROSSINGS_PER_AXIS = 2;

function clamped(value: number, half: number): number {
    return value < -half ? -half : value > half ? half : value;
}

export function closestParameterToPoint(capsules: Float64Array, offset: number, x: number, y: number, z: number): number {
    const axis = offset + CAPSULE_AXIS;
    const along = (x - capsules[offset + BOX_CENTRE_X]) * capsules[axis + AXIS_X] + (y - capsules[offset + BOX_CENTRE_Y]) * capsules[axis + AXIS_Y]
        + (z - capsules[offset + BOX_CENTRE_Z]) * capsules[axis + AXIS_Z];
    return clamped(along, capsules[offset + CAPSULE_HALF]);
}

export function writeClosestSegmentParameters(ax: number, ay: number, az: number, ux: number, uy: number, uz: number, halfA: number,
                                              bx: number, by: number, bz: number, vx: number, vy: number, vz: number, halfB: number, out: Float64Array): void {
    const dx = ax - bx, dy = ay - by, dz = az - bz;
    const cosine = ux * vx + uy * vy + uz * vz;
    const alongA = ux * dx + uy * dy + uz * dz, alongB = vx * dx + vy * dy + vz * dz;
    const denominator = 1 - cosine * cosine;
    let s = denominator > PARALLEL_SINE_SQUARED ? clamped((cosine * alongB - alongA) / denominator, halfA) : MIDDLE;
    let t = cosine * s + alongB;
    if (t < -halfB || t > halfB) {
        t = clamped(t, halfB);
        s = clamped(cosine * t - alongA, halfA);
    }
    out[OWN_PARAMETER] = s;
    out[OTHER_PARAMETER] = t;
}

export function writeClosestCapsuleParameters(a: Float64Array, oa: number, b: Float64Array, ob: number, out: Float64Array): void {
    const ua = oa + CAPSULE_AXIS, ub = ob + CAPSULE_AXIS;
    writeClosestSegmentParameters(a[oa + BOX_CENTRE_X], a[oa + BOX_CENTRE_Y], a[oa + BOX_CENTRE_Z], a[ua + AXIS_X], a[ua + AXIS_Y], a[ua + AXIS_Z], a[oa + CAPSULE_HALF],
        b[ob + BOX_CENTRE_X], b[ob + BOX_CENTRE_Y], b[ob + BOX_CENTRE_Z], b[ub + AXIS_X], b[ub + AXIS_Y], b[ub + AXIS_Z], b[ob + CAPSULE_HALF], out);
}

export class SegmentInBox {
    public readonly offsets = new Float64Array(BOX_AXES);
    public readonly directions = new Float64Array(BOX_AXES);
    public readonly halves = new Float64Array(BOX_AXES);
    private readonly breakpoints = new Float64Array(SEGMENT_ENDS + CROSSINGS_PER_AXIS * BOX_AXES);
    private pieceFlat = false;

    public load(capsules: Float64Array, capsuleOffset: number, boxes: Float64Array, boxOffset: number): void {
        const rx = capsules[capsuleOffset + BOX_CENTRE_X] - boxes[boxOffset + BOX_CENTRE_X];
        const ry = capsules[capsuleOffset + BOX_CENTRE_Y] - boxes[boxOffset + BOX_CENTRE_Y];
        const rz = capsules[capsuleOffset + BOX_CENTRE_Z] - boxes[boxOffset + BOX_CENTRE_Z];
        const axis = capsuleOffset + CAPSULE_AXIS, wx = capsules[axis + AXIS_X], wy = capsules[axis + AXIS_Y], wz = capsules[axis + AXIS_Z];
        for (let k = 0; k < BOX_AXES; k++) {
            const start = axisOffset(boxOffset, k);
            this.offsets[k] = alongAxis(boxes, start, rx, ry, rz);
            this.directions[k] = alongAxis(boxes, start, wx, wy, wz);
            this.halves[k] = halfExtent(boxes, boxOffset, k);
        }
    }

    public coordinate(axis: number, s: number): number {
        return this.offsets[axis] + this.directions[axis] * s;
    }

    public gapSquaredAt(s: number): number {
        let sum = 0;
        for (let k = 0; k < BOX_AXES; k++) {
            const along = this.coordinate(k, s), half = this.halves[k];
            const gap = along < -half ? along + half : along > half ? along - half : 0;
            sum += gap * gap;
        }
        return sum;
    }

    public closestParameter(segmentHalf: number): number {
        if (!(segmentHalf > 0)) return MIDDLE;
        const breakpoints = this.breakpoints;
        let count = 0;
        breakpoints[count++] = -segmentHalf;
        for (let k = 0; k < BOX_AXES; k++) {
            const direction = this.directions[k];
            if (direction === 0) continue;
            const offset = this.offsets[k], half = this.halves[k];
            const atLow = (-half - offset) / direction, atHigh = (half - offset) / direction;
            if (atLow > -segmentHalf && atLow < segmentHalf) breakpoints[count++] = atLow;
            if (atHigh > -segmentHalf && atHigh < segmentHalf) breakpoints[count++] = atHigh;
        }
        breakpoints[count++] = segmentHalf;
        this.sortBreakpoints(count);
        let best = -segmentHalf, bestGap = Infinity;
        for (let k = 1; k < count; k++) {
            const s = this.pieceMinimum(breakpoints[k - 1], breakpoints[k]), gap = this.gapSquaredAt(s);
            if (gap > bestGap || (gap === bestGap && !this.pieceFlat)) continue;
            bestGap = gap;
            best = s;
        }
        return best;
    }

    private pieceMinimum(from: number, to: number): number {
        const middle = (from + to) * HALF;
        let curvature = 0, slope = 0;
        for (let k = 0; k < BOX_AXES; k++) {
            const direction = this.directions[k], offset = this.offsets[k], half = this.halves[k], along = offset + direction * middle;
            if (along >= -half && along <= half) continue;
            curvature += direction * direction;
            slope += direction * (offset - (along < 0 ? -half : half));
        }
        this.pieceFlat = curvature === 0;
        if (this.pieceFlat) return middle;
        const s = -slope / curvature;
        return s < from ? from : s > to ? to : s;
    }

    private sortBreakpoints(count: number): void {
        const breakpoints = this.breakpoints;
        for (let k = 1; k < count; k++) {
            const value = breakpoints[k];
            let j = k - 1;
            while (j >= 0 && breakpoints[j] > value) {
                breakpoints[j + 1] = breakpoints[j];
                j--;
            }
            breakpoints[j + 1] = value;
        }
    }
}
