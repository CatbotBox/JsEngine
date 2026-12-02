import {describe, expect, test} from "../testing/harness";
import {BinaryHeap} from "./binaryHeap";

interface Labelled {
    readonly priority: number;
    readonly label: string;
}

const smallestFirst = (a: number, b: number): boolean => a < b;
const lowerPriorityFirst = (a: Labelled, b: Labelled): boolean => a.priority < b.priority;

function drained<T>(heap: BinaryHeap<T>): T[] {
    const items: T[] = [];
    while (!heap.isEmpty) items.push(heap.pop());
    return items;
}

describe("BinaryHeap", () => {
    test("pops items in ordering order, duplicates included", () => {
        const heap = new BinaryHeap(smallestFirst);
        for (const value of [5, 3, 8, 3, 1, 9, 5, 0, 8]) heap.push(value);

        expect(heap.count).toBe(9);
        expect(heap.peek()).toBe(0);
        expect(drained(heap)).toEqual([0, 1, 3, 3, 5, 5, 8, 8, 9]);
        expect(heap.count).toBe(0);
    });

    test("keeps order across interleaved pushes and pops", () => {
        const heap = new BinaryHeap(smallestFirst);
        heap.push(4);
        heap.push(2);
        heap.push(6);
        expect(heap.pop()).toBe(2);

        heap.push(1);
        heap.push(5);
        expect(heap.pop()).toBe(1);
        expect(heap.pop()).toBe(4);

        heap.push(3);
        expect(drained(heap)).toEqual([3, 5, 6]);
    });

    test("the ordering decides which of equal items comes out first", () => {
        const heap = new BinaryHeap(lowerPriorityFirst);
        heap.push({priority: 2, label: "late"});
        heap.push({priority: 1, label: "early"});
        heap.push({priority: 2, label: "late"});

        expect(drained(heap).map(item => item.label)).toEqual(["early", "late", "late"]);
    });

    test("peek and pop throw when empty", () => {
        const heap = new BinaryHeap(smallestFirst);

        expect(() => heap.peek()).toThrow("empty");
        expect(() => heap.pop()).toThrow("empty");
    });

    test("clear empties the heap", () => {
        const heap = new BinaryHeap(smallestFirst);
        heap.push(1);
        heap.push(2);
        heap.clear();

        expect(heap.isEmpty).toBe(true);
        expect(() => heap.pop()).toThrow("empty");
    });
});
