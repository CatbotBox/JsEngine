import {describe, expect, test} from "../../testing/harness";
import {Mulberry32Random} from "../../math/randomSource";
import {sortAscending} from "./sortAscending";

const SEED = 20261129;
const SIZES = [0, 1, 2, 31, 32, 33, 100, 1000];
const VALUE_RANGE = 50;
const UNSORTED_TAIL = -7;

describe("sortAscending", () => {
    test("it sorts the first count values ascending, small and large, with duplicates", () => {
        const random = new Mulberry32Random(SEED);
        for (const size of SIZES) {
            const values = Int32Array.from({length: size}, () => Math.floor(random.next() * VALUE_RANGE));
            const expected = Array.from(values).sort((a, b) => a - b);
            sortAscending(values, size);
            expect(Array.from(values)).toEqual(expected);
        }
    });

    test("it leaves values past count alone", () => {
        const values = Int32Array.from([3, 1, 2, UNSORTED_TAIL, UNSORTED_TAIL - 1]);
        sortAscending(values, 3);
        expect(Array.from(values)).toEqual([1, 2, 3, UNSORTED_TAIL, UNSORTED_TAIL - 1]);
    });
});
