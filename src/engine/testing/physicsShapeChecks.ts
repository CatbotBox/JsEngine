import {BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_HALF_0} from "../physics/shapes/box";
import {expect} from "./harness";

const CLOSE_DIGITS = 9;
const AXES = [BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2];
const SIGNS = [-1, 1];

export function expectClose(actual: readonly number[], expected: readonly number[], digits: number = CLOSE_DIGITS): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, k) => expect(value).toBeCloseTo(expected[k], digits));
}

function corner(box: Float64Array, signs: number[]): number[] {
    return [0, 1, 2].map(c => box[BOX_CENTRE_X + c] + AXES.reduce((sum, axis, k) => sum + signs[k] * box[BOX_HALF_0 + k] * box[axis + c], 0));
}

function segmentHitsBox(from: number[], to: number[], box: Float64Array): boolean {
    let enter = 0, exit = 1;
    for (let k = 0; k < AXES.length; k++) {
        const axis = AXES[k], half = box[BOX_HALF_0 + k];
        const start = [0, 1, 2].reduce((sum, c) => sum + (from[c] - box[BOX_CENTRE_X + c]) * box[axis + c], 0);
        const delta = [0, 1, 2].reduce((sum, c) => sum + (to[c] - from[c]) * box[axis + c], 0);
        if (delta === 0) {
            if (Math.abs(start) > half) return false;
            continue;
        }
        const t0 = (-half - start) / delta, t1 = (half - start) / delta;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
        if (enter > exit) return false;
    }
    return true;
}

export function edgesHit(a: Float64Array, b: Float64Array): boolean {
    for (const s0 of SIGNS) for (const s1 of SIGNS) for (const s2 of SIGNS) {
        for (let k = 0; k < AXES.length; k++) {
            const flipped = [s0, s1, s2];
            if (flipped[k] > 0) continue;
            const from = corner(a, flipped);
            flipped[k] = -flipped[k];
            if (segmentHitsBox(from, corner(a, flipped), b)) return true;
        }
    }
    return false;
}
