import {describe, expect, test} from "../../testing/harness";
import {Mulberry32Random} from "../../math/randomSource";
import {RadixSorter} from "./radixSort";

const COUNT = 3000;
const KEY_RANGE = 1 << 30;
const SEED = 7;
const DUPLICATED_KEY = 42;
const STABLE_KEYS = [DUPLICATED_KEY, 1, DUPLICATED_KEY, 0, DUPLICATED_KEY];

describe("RadixSorter", () => {
    test("sorts 30-bit keys ascending and carries each value with its key", () => {
        const sorter = new RadixSorter(), random = new Mulberry32Random(SEED);
        sorter.ensureCapacity(COUNT);
        const original = new Map<number, number>();
        for (let i = 0; i < COUNT; i++) {
            const key = Math.floor(random.next() * KEY_RANGE);
            sorter.keys[i] = key;
            sorter.values[i] = i;
            original.set(i, key);
        }
        sorter.sort(COUNT);
        for (let i = 1; i < COUNT; i++) expect(sorter.keys[i - 1] <= sorter.keys[i]).toBe(true);
        for (let i = 0; i < COUNT; i++) expect(original.get(sorter.values[i])).toBe(sorter.keys[i]);
    });

    test("is stable: equal keys keep their input order", () => {
        const sorter = new RadixSorter();
        STABLE_KEYS.forEach((key, i) => {
            sorter.keys[i] = key;
            sorter.values[i] = i;
        });
        sorter.sort(STABLE_KEYS.length);
        expect(Array.from(sorter.values.subarray(0, STABLE_KEYS.length))).toEqual([3, 1, 0, 2, 4]);
    });
});
