import {describe, expect, test} from "@jsengine/engine/testing";
import {cornerPlates, edgeBars, edgeModules, modulesAlong, SizedMeshes} from "./partLayouts";
import {PartAssembler} from "./partAssembler";

const DIGITS = 6;
const ROUNDING_UNITS = 1e-6;

describe("part layouts", () => {
    test("whole modules fill a length exactly", () => {
        const {count, pitchUnits} = modulesAlong(1.9, 0.4);
        expect(count).toBe(5);
        expect(count * pitchUnits).toBeCloseTo(1.9, DIGITS);
    });

    test("a length shorter than one module still gets one", () => {
        expect(modulesAlong(0.1, 0.4)).toEqual({count: 1, pitchUnits: 0.1});
    });

    test("edge bars and corner plates lie on the edges of the pad", () => {
        for (const {at: [x, y, z]} of edgeBars(1, 0.7, 0.2, 0.1)) {
            expect(Math.max(Math.abs(x) / 1, Math.abs(z) / 0.7)).toBeCloseTo(1, DIGITS);
            expect(y).toBe(0.2);
        }
        expect(cornerPlates(1, 0.7, 0).map(({at: [x, , z]}) => [Math.abs(x), Math.abs(z)])).toEqual(Array.from({length: 4}, () => [1, 0.7]));
    });

    test("edge modules stay between the corners on all four sides", () => {
        const placements = edgeModules(1, 0.5, 0, 0.1, 0.3);
        expect(placements.length).toBe(2 * modulesAlong(1.8, 0.3).count + 2 * modulesAlong(0.8, 0.3).count);
        for (const {at: [x, , z]} of placements) {
            expect(Math.abs(x)).toBeLessThan(1 + ROUNDING_UNITS);
            expect(Math.abs(z)).toBeLessThan(0.5 + ROUNDING_UNITS);
        }
    });

    test("pieces of the same size share one mesh", () => {
        const meshes = new SizedMeshes(), build = () => new PartAssembler();
        expect(meshes.of("pad", [1, 1, 1], build)).toBe(meshes.of("pad", [1, 1, 1], build));
        expect(meshes.of("pad", [2, 1, 1], build)).not.toBe(meshes.of("pad", [1, 1, 1], build));
    });
});
