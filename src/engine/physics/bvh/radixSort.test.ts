import {describe, expect, test} from "../../testing/harness";
import {Mulberry32Random} from "../../math/randomSource";
import {ENTITY_HANDLE_BITS} from "../contactList";
import {MORTON_CODE_BITS} from "./morton";
import {RadixSorter} from "./radixSort";

const COUNT = 3000;
const KEY_RANGE = 1 << 30;
const HANDLE_RANGE = 2 ** 32;
const HIGH_BIT = 2 ** 31, LARGEST_KEY = HANDLE_RANGE - 1;
const SEED = 7;
const DUPLICATED_KEY = 42;
const STABLE_KEYS = [DUPLICATED_KEY, 1, DUPLICATED_KEY, 0, DUPLICATED_KEY];
const HIGH_KEYS = [HIGH_BIT + 5, 3, LARGEST_KEY, HIGH_BIT, HIGH_BIT - 1, HIGH_BIT + 5];

function sortedRandomKeys(keyBits: number, range: number): RadixSorter {
    const sorter = new RadixSorter(keyBits), random = new Mulberry32Random(SEED);
    sorter.ensureCapacity(COUNT);
    for (let i = 0; i < COUNT; i++) {
        sorter.keys[i] = Math.floor(random.next() * range);
        sorter.values[i] = i;
    }
    sorter.sort(COUNT);
    return sorter;
}

function originalKeys(range: number): number[] {
    const random = new Mulberry32Random(SEED);
    return Array.from({length: COUNT}, () => Math.floor(random.next() * range));
}

describe("RadixSorter", () => {
    test("sorts 30-bit keys ascending and carries each value with its key", () => {
        const sorter = sortedRandomKeys(MORTON_CODE_BITS, KEY_RANGE), original = originalKeys(KEY_RANGE);
        for (let i = 1; i < COUNT; i++) expect(sorter.keys[i - 1] <= sorter.keys[i]).toBe(true);
        for (let i = 0; i < COUNT; i++) expect(original[sorter.values[i]]).toBe(sorter.keys[i]);
    });

    test("sorts full 32-bit keys as unsigned, keys at and above 2^31 last", () => {
        const sorter = sortedRandomKeys(ENTITY_HANDLE_BITS, HANDLE_RANGE), original = originalKeys(HANDLE_RANGE);
        expect(original.some(key => key >= HIGH_BIT)).toBe(true);
        for (let i = 1; i < COUNT; i++) expect(sorter.keys[i - 1] <= sorter.keys[i]).toBe(true);
        for (let i = 0; i < COUNT; i++) expect(original[sorter.values[i]]).toBe(sorter.keys[i]);

        const high = new RadixSorter(ENTITY_HANDLE_BITS);
        HIGH_KEYS.forEach((key, i) => {
            high.keys[i] = key;
            high.values[i] = i;
        });
        high.sort(HIGH_KEYS.length);
        expect(Array.from(high.values.subarray(0, HIGH_KEYS.length))).toEqual([1, 4, 3, 0, 5, 2]);
    });

    test("is stable: equal keys keep their input order", () => {
        const sorter = new RadixSorter(MORTON_CODE_BITS);
        STABLE_KEYS.forEach((key, i) => {
            sorter.keys[i] = key;
            sorter.values[i] = i;
        });
        sorter.sort(STABLE_KEYS.length);
        expect(Array.from(sorter.values.subarray(0, STABLE_KEYS.length))).toEqual([3, 1, 0, 2, 4]);
    });
});
