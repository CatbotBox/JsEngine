import {describe, expect, test} from "../testing/harness";
import {AverageStat} from "./averageStat";
import {VecArray} from "../math/types/vecArray";

describe("AverageStat", () => {
    test("averages over the samples held, not the window capacity", () => {
        const stat = new AverageStat(10);
        stat.add(30);
        stat.add(60);

        expect(stat.sampleSize).toBe(2);
        expect(stat.getAvg()).toBe(45);
    });

    test("still averages correctly once the window is full and wrapping", () => {
        const stat = new AverageStat(3);
        for (const v of [1, 2, 3]) stat.add(v);
        expect(stat.getAvg()).toBe(2);

        stat.add(4);
        expect(stat.sampleSize).toBe(3);
        expect(stat.getAvg()).toBe(3);
    });
});

describe("VecArray.isVecArray", () => {
    test("accepts a matching factor and rejects a mismatching one", () => {
        const vecs = new VecArray(2, 3);

        expect(VecArray.isVecArray(vecs, 3)).toBe(true);
        expect(VecArray.isVecArray(vecs, 2)).toBe(false);
    });

    test("with no factor given, checks only the shape", () => {
        expect(VecArray.isVecArray(new VecArray(1, 3))).toBe(true);
        expect(VecArray.isVecArray({})).toBe(false);
    });
});
