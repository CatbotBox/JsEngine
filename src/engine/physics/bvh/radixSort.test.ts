import {describe, expect, test} from "../../testing/harness";
import {Dice} from "../../testing/dice";
import {ENTITY_HANDLE_BITS} from "../contactList";
import {MORTON_CODE_BITS} from "./morton";
import {RadixSorter} from "./radixSort";

const COUNT = 3000;
const DISTINCT_KEYS = 500;

describe("RadixSorter", () => {
    test("orders any number of keys as unsigned, up to the largest, and leaves equal keys in the order they came", () => {
        for (const bits of [MORTON_CODE_BITS, ENTITY_HANDLE_BITS]) {
            const dice = new Dice(7), keyStep = Math.floor((2 ** bits - 1) / (DISTINCT_KEYS - 1));
            const keys = Array.from({length: COUNT}, () => dice.below(DISTINCT_KEYS) * keyStep);
            const sorter = new RadixSorter(bits);
            sorter.ensureCapacity(COUNT);
            keys.forEach((key, i) => {
                sorter.keys[i] = key;
                sorter.values[i] = i;
            });
            sorter.sort(COUNT);
            const expected = keys.map((_, i) => i).sort((a, b) => keys[a] - keys[b] || a - b);
            expect([...sorter.values.subarray(0, COUNT)]).toEqual(expected);
            expect([...sorter.keys.subarray(0, COUNT)]).toEqual(expected.map(i => keys[i]));
        }
    });
});
