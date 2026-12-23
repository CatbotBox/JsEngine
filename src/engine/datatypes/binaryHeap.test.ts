import {describe, expect, test} from "../testing/harness";
import {BinaryHeap} from "./binaryHeap";

function smallestFirst(a: number, b: number): boolean {
    return a < b;
}

describe("BinaryHeap", () => {
    test("pops in the given order, duplicates included, with pushes and pops mixed", () => {
        const heap = new BinaryHeap(smallestFirst);
        for (const value of [5, 3, 8, 3, 1, 9, 5, 0, 8]) heap.push(value);
        expect([heap.count, heap.peek(), heap.pop(), heap.pop()]).toEqual([9, 0, 0, 1]);

        heap.push(4);
        const popped: number[] = [];
        while (!heap.isEmpty) popped.push(heap.pop());
        expect(popped).toEqual([3, 3, 4, 5, 5, 8, 8, 9]);
    });

    test("an empty or cleared heap refuses peek and pop", () => {
        const heap = new BinaryHeap(smallestFirst);
        expect(() => heap.peek()).toThrow("empty");
        heap.push(1);
        heap.clear();
        expect(heap.isEmpty).toBe(true);
        expect(() => heap.pop()).toThrow("empty");
    });
});
