import {alongAxis, axisOffset, BOX_AXES, halfExtent} from "../contacts/boxAxes";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z} from "./box";
import {CAPSULE_AXIS} from "./capsule";
import {HALF} from "../../math/units";

const MIDDLE = 0;
const SEGMENT_ENDS = 2, CROSSINGS_PER_AXIS = 2;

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
