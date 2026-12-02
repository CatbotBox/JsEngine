import {describe, expect, test} from "../../testing/harness";
import {fractionAtOffset, offsetAtFraction, sampleAtFraction, sampleFraction} from "./uiColorPickerAxis";
import {HALF} from "../../math/units";

const EXTENT_UNITS = 9;
const LAST_UNIT_CENTRE = 8.5;
const MIDDLE = 4.5;
const CELL_SAMPLES_ACROSS = 1;
const CELL_SAMPLES_DOWN = 2;
const PIXEL_SAMPLES = 8;
const SINGLE_UNIT = 1;

function samplesOf(samplesPerUnit: number): number[] {
    return Array.from({length: EXTENT_UNITS * samplesPerUnit}, (_, sample) => sample);
}

describe("colour picker axis", () => {
    test("the centres of the first and last units are the ends of the range, so whole-cell pointers reach both", () => {
        expect([fractionAtOffset(HALF, EXTENT_UNITS), fractionAtOffset(MIDDLE, EXTENT_UNITS), fractionAtOffset(LAST_UNIT_CENTRE, EXTENT_UNITS)]).toEqual([0, HALF, 1]);
        expect([fractionAtOffset(-EXTENT_UNITS, EXTENT_UNITS), fractionAtOffset(EXTENT_UNITS * 2, EXTENT_UNITS)]).toEqual([0, 1]);
    });

    test("offsets and fractions invert each other inside the range", () => {
        expect([0, 0.25, HALF, 1].map(fraction => fractionAtOffset(offsetAtFraction(fraction, EXTENT_UNITS), EXTENT_UNITS))).toEqual([0, 0.25, HALF, 1]);
    });

    test("a single-unit axis spans the unit instead of dividing by zero", () => {
        expect([fractionAtOffset(0, SINGLE_UNIT), fractionAtOffset(HALF, SINGLE_UNIT), offsetAtFraction(1, SINGLE_UNIT)]).toEqual([0, HALF, 1]);
    });

    test("one sample per unit finds the marker on the very sample it shows", () => {
        const samples = samplesOf(CELL_SAMPLES_ACROSS);
        expect(samples.map(sample => sampleAtFraction(sampleFraction(sample, CELL_SAMPLES_ACROSS, EXTENT_UNITS), CELL_SAMPLES_ACROSS, EXTENT_UNITS, samples.length))).toEqual(samples);
    });

    test("with several samples per unit the marker lands within one sample of where the fraction is shown", () => {
        for (const samplesPerUnit of [CELL_SAMPLES_DOWN, PIXEL_SAMPLES]) {
            const samples = samplesOf(samplesPerUnit);
            const misplaced = samples.filter(sample => {
                const marker = sampleAtFraction(sampleFraction(sample, samplesPerUnit, EXTENT_UNITS), samplesPerUnit, EXTENT_UNITS, samples.length);
                return Math.abs(marker - sample) > 1 && sampleFraction(marker, samplesPerUnit, EXTENT_UNITS) !== sampleFraction(sample, samplesPerUnit, EXTENT_UNITS);
            });
            expect(misplaced).toEqual([]);
        }
    });
});
