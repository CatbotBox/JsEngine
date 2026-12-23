import {describe, expect, test} from "../testing/harness";
import {RingQueue} from "./ringQueue";

describe("RingQueue", () => {
    test("add grows past the first capacity and dequeue returns the oldest first", () => {
        const queue = new RingQueue<number>(2);
        for (const value of [1, 2, 3]) queue.add(value);
        expect([queue.count, queue.peek(), queue.dequeue(), queue.dequeue(), queue.dequeue()]).toEqual([3, 1, 1, 2, 3]);
    });

    test("addAndOverride replaces the oldest once full and returns it", () => {
        const queue = new RingQueue<number>(2);
        expect([queue.addAndOverride(1), queue.addAndOverride(2), queue.isFull, queue.addAndOverride(3), queue.count]).toEqual([undefined, undefined, true, 1, 2]);
    });

    test("an empty queue refuses peek and answers tryPeek with undefined", () => {
        const queue = new RingQueue<number>(2);
        expect(() => queue.peek()).toThrow("empty");
        expect(queue.tryPeek()).toBe(undefined);
    });
});
