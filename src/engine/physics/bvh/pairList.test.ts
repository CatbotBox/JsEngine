import {describe, expect, test} from "../../testing/harness";
import {PairList} from "./pairList";

const MANY_PAIRS = 5000;

function pairsOf(list: PairList): number[][] {
    return Array.from({length: list.pairCount}, (_, k) => [list.pairA[k], list.pairB[k]]);
}

describe("PairList", () => {
    test("pushOrdered stores the smaller item first", () => {
        const list = new PairList();
        list.pushOrdered(7, 3);
        list.pushOrdered(1, 2);
        expect(pairsOf(list)).toEqual([[3, 7], [1, 2]]);
    });

    test("grows past its initial capacity keeping every pair", () => {
        const list = new PairList();
        for (let k = 0; k < MANY_PAIRS; k++) list.push(k, k + 1);
        expect(list.pairCount).toBe(MANY_PAIRS);
        expect([list.pairA[MANY_PAIRS - 1], list.pairB[MANY_PAIRS - 1]]).toEqual([MANY_PAIRS - 1, MANY_PAIRS]);
    });

    test("truncate keeps the first pairs and clear empties the list", () => {
        const list = new PairList();
        list.push(1, 2);
        list.push(3, 4);
        list.truncate(1);
        expect(pairsOf(list)).toEqual([[1, 2]]);
        list.clear();
        expect(list.pairCount).toBe(0);
    });
});
