import {describe, expect, test} from "../testing/harness";
import {Mulberry32Random} from "../math/randomSource";
import {RadixSorter} from "./bvh/radixSort";
import {ContactList, diffSortedContacts, ENTITY_HANDLE_BITS, sortContacts} from "./contactList";
import type {ReadonlyContactList} from "./contactList";

const HIGH_BIT = 2 ** 31, HANDLE_RANGE = 2 ** 32;
const RANDOM_CONTACTS = 500, SEED = 11, FEW_HANDLES = 40;

type Pair = readonly [number, number];

function listOf(pairs: readonly Pair[]): ContactList {
    const list = new ContactList();
    for (const [subject, other] of pairs) list.push(subject, other);
    return list;
}

function pairsOf(list: ReadonlyContactList): Pair[] {
    return Array.from({length: list.count}, (_, k): Pair => [list.subjectAt(k), list.otherAt(k)]);
}

function diffOf(previous: readonly Pair[], current: readonly Pair[]): {entered: Pair[], stayed: Pair[], exited: Pair[]} {
    const entered = new ContactList(), stayed = new ContactList(), exited = new ContactList();
    diffSortedContacts(listOf(previous), listOf(current), entered, stayed, exited);
    return {entered: pairsOf(entered), stayed: pairsOf(stayed), exited: pairsOf(exited)};
}

function byUnsignedPair(a: Pair, b: Pair): number {
    return a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1];
}

describe("ContactList", () => {
    test("grows past its first capacity and keeps every pair", () => {
        const pairs = Array.from({length: RANDOM_CONTACTS}, (_, k): Pair => [k, HIGH_BIT + k]);
        expect(pairsOf(listOf(pairs))).toEqual(pairs);
    });

    test("a sorted diff splits pairs into entered, stayed and exited, each still sorted", () => {
        const previous: Pair[] = [[1, 2], [1, 5], [3, 1], [4, 4]];
        const current: Pair[] = [[1, 5], [1, 7], [2, 1], [4, 4], [9, 9]];
        expect(diffOf(previous, current)).toEqual({entered: [[1, 7], [2, 1], [9, 9]], stayed: [[1, 5], [4, 4]], exited: [[1, 2], [3, 1]]});
    });

    test("a diff against an empty side enters or exits everything", () => {
        const pairs: Pair[] = [[1, 2], [3, 4]];
        expect(diffOf([], pairs)).toEqual({entered: pairs, stayed: [], exited: []});
        expect(diffOf(pairs, [])).toEqual({entered: [], stayed: [], exited: pairs});
        expect(diffOf([], [])).toEqual({entered: [], stayed: [], exited: []});
    });

    test("handles at and above 2^31 compare unsigned", () => {
        const previous: Pair[] = [[5, HIGH_BIT], [HIGH_BIT, 1]];
        const current: Pair[] = [[5, 7], [5, HIGH_BIT], [HIGH_BIT + 1, 1]];
        expect(diffOf(previous, current)).toEqual({entered: [[5, 7], [HIGH_BIT + 1, 1]], stayed: [[5, HIGH_BIT]], exited: [[HIGH_BIT, 1]]});
    });

    test("sorting orders pairs by unsigned subject, then other, high handles included", () => {
        const random = new Mulberry32Random(SEED), handles = Array.from({length: FEW_HANDLES}, () => Math.floor(random.next() * HANDLE_RANGE));
        const seen = new Set<string>(), pairs: Pair[] = [];
        while (pairs.length < RANDOM_CONTACTS) {
            const pair: Pair = [handles[Math.floor(random.next() * FEW_HANDLES)], handles[Math.floor(random.next() * FEW_HANDLES)]];
            if (seen.has(pair.join())) continue;
            seen.add(pair.join());
            pairs.push(pair);
        }
        expect(handles.some(handle => handle >= HIGH_BIT)).toBe(true);
        const sorted = new ContactList();
        sortContacts(listOf(pairs), new RadixSorter(ENTITY_HANDLE_BITS), sorted);
        expect(pairsOf(sorted)).toEqual([...pairs].sort(byUnsignedPair));
    });

    test("sorting one pair or none copies them unchanged", () => {
        const sorted = new ContactList(), sorter = new RadixSorter(ENTITY_HANDLE_BITS);
        sortContacts(listOf([[HIGH_BIT, 3]]), sorter, sorted);
        expect(pairsOf(sorted)).toEqual([[HIGH_BIT, 3]]);
        sortContacts(listOf([]), sorter, sorted);
        expect(sorted.count).toBe(0);
    });
});
