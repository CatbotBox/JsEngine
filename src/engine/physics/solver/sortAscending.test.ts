import {describe, expect, test} from "../../testing/harness";
import {Mulberry32Random} from "../../math/randomSource";
import {sortAscending} from "./sortAscending";

const SEED = 20261129;
const SIZES = [0, 1, 2, 31, 32, 33, 100, 1000];
const VALUE_RANGE = 50;
const UNSORTED_TAIL = -7;

describe("sortAscending", () => {
    test("it sorts the first count values ascending, small and large, with duplicates, and leaves the rest alone", () => {
        const random = new Mulberry32Random(SEED);
        for (const size of SIZES) {
            const unsorted = Array.from({length: size}, () => Math.floor(random.next() * VALUE_RANGE)), values = Int32Array.from([...unsorted, UNSORTED_TAIL]);
            const expected = [...unsorted.sort((a, b) => a - b), UNSORTED_TAIL];
            sortAscending(values, size);
            expect(Array.from(values)).toEqual(expected);
        }
    });

});
