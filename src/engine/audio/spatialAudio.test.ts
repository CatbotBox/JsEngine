import {describe, expect, test} from "../testing/harness";
import {linearRolloffGain, listenerDistanceUnits, stereoPan} from "./spatialAudio";

const DIGITS = 9;
const IGNORE_Z = true;
const KEEP_Z = false;

describe("linearRolloffGain", () => {
    test("is full at or inside the minimum distance, falls linearly to silent at the maximum and stays silent beyond", () => {
        expect([0, 1, 2, 5.5, 10, 20].map(distance => linearRolloffGain(distance, 1, 10))).toEqual([1, 1, 8 / 9, 0.5, 0, 0]);
    });

    test("a minimum at or past the maximum is full inside the minimum and silent outside", () => {
        expect([0, 3, 4, 6].map(distance => linearRolloffGain(distance, 5, 5))).toEqual([1, 1, 1, 0]);
        expect([4, 6, 9].map(distance => linearRolloffGain(distance, 5, 2))).toEqual([1, 0, 0]);
    });
});

describe("listenerDistanceUnits", () => {
    test("measures the offset's length, without z when ignoreZ", () => {
        expect([listenerDistanceUnits(3, 4, 12, KEEP_Z), listenerDistanceUnits(3, 4, 12, IGNORE_Z)]).toEqual([13, 5]);
    });
});

describe("stereoPan", () => {
    test("is the cosine between the offset and the listener's right axis", () => {
        expect(stereoPan(5, 0, 0, 1, 0, 0, KEEP_Z)).toBe(1);
        expect(stereoPan(-5, 0, 0, 1, 0, 0, KEEP_Z)).toBe(-1);
        expect(stereoPan(0, 5, 0, 1, 0, 0, KEEP_Z)).toBe(0);
        expect(stereoPan(1, 1, 0, 2, 0, 0, KEEP_Z)).toBeCloseTo(Math.SQRT1_2, DIGITS);
    });

    test("is centred at zero distance or with a degenerate right axis", () => {
        expect(stereoPan(0, 0, 0, 1, 0, 0, KEEP_Z)).toBe(0);
        expect(stereoPan(3, 0, 0, 0, 0, 0, KEEP_Z)).toBe(0);
    });

    test("ignoreZ drops z from the offset and the right axis before normalising", () => {
        expect(stereoPan(1, 0, 1, 1, 0, 0, KEEP_Z)).toBeCloseTo(Math.SQRT1_2, DIGITS);
        expect(stereoPan(1, 0, 1, 1, 0, 0, IGNORE_Z)).toBe(1);
        expect(stereoPan(0, 0, 4, 1, 0, 0, IGNORE_Z)).toBe(0);
        expect(stereoPan(3, 0, 0, 0, 0, 1, IGNORE_Z)).toBe(0);
    });
});
