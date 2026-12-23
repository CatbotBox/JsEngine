import {describe, expect, test} from "../../testing/harness";
import {edgesHit} from "../../testing/physicsShapeChecks";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {Mulberry32Random} from "../../math/randomSource";
import {LocalToWorld} from "../../translation/localToWorld";
import {BOX_STRIDE} from "./box";
import {writeBoxFromMatrix} from "./boxFromMatrix";
import {boxOverlapsBox} from "./boxOverlap";

const START = 0;
const RANDOM_PAIRS = 3000, RANDOM_SEED = 20261127, SPREAD_UNITS = 3, MIN_HALF_UNITS = 0.2, MAX_HALF_UNITS = 1.5;

function boxOf(x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number, halfX: number, halfY: number, halfZ: number): Float64Array {
    const matrix = new Float32Array(MAT4_FLOATS), box = new Float64Array(BOX_STRIDE);
    const length = Math.hypot(qx, qy, qz, qw);
    LocalToWorld.fromTRSAt(matrix, START, x, y, z, qx / length, qy / length, qz / length, qw / length, 1, 1, 1);
    writeBoxFromMatrix(matrix, START, halfX, halfY, halfZ, box, START);
    return box;
}

describe("boxOverlapsBox", () => {
    test("agrees with an edge-crossing reference on random oriented boxes, edge-edge contacts included", () => {
        const random = new Mulberry32Random(RANDOM_SEED);
        const between = (min: number, max: number) => min + random.next() * (max - min);
        const randomBox = () => boxOf(between(-SPREAD_UNITS, SPREAD_UNITS), between(-SPREAD_UNITS, SPREAD_UNITS), between(-SPREAD_UNITS, SPREAD_UNITS),
            between(-1, 1), between(-1, 1), between(-1, 1), between(-1, 1),
            between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS), between(MIN_HALF_UNITS, MAX_HALF_UNITS));
        let overlapping = 0, mismatches = 0;
        for (let pair = 0; pair < RANDOM_PAIRS; pair++) {
            const a = randomBox(), b = randomBox();
            const expected = edgesHit(a, b) || edgesHit(b, a);
            if (expected) overlapping++;
            if (boxOverlapsBox(a, START, b, START) !== expected || boxOverlapsBox(b, START, a, START) !== expected) mismatches++;
        }
        expect(mismatches).toBe(0);
        expect(overlapping).toBeGreaterThan(RANDOM_PAIRS / 10);
    });
});
