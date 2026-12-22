import {describe, expect, test} from "../../../engine/testing/harness";
import {DepthOrder} from "./depthOrder";

const DEPTHS = 500;
const LAYERS = 7;
const LARGE_STEP = 7919;

function fill(order: DepthOrder, depths: readonly number[]): void {
    order.begin();
    for (const depth of depths) order.add(depth);
}

function sortedSlots(order: DepthOrder, count: number): number[] {
    return [...order.slotsBackToFront().subarray(0, count)];
}

function stablySortedSlots(depths: readonly number[]): number[] {
    return depths.map((_, slot) => slot).sort((a, b) => depths[b] - depths[a] || a - b);
}

describe("DepthOrder", () => {
    test("depths already back to front need no sorting", () => {
        const order = new DepthOrder();
        for (const depths of [[], [3], [5, 5, 2, 2, -1]]) {
            fill(order, depths);
            expect(order.isBackToFront).toBe(true);
        }
    });

    test("farther depths come first and equal ones keep the order they were added in", () => {
        const order = new DepthOrder(), depths = [0, 5, 0, -3, 5, 1];
        fill(order, depths);
        expect(order.isBackToFront).toBe(false);
        expect(sortedSlots(order, depths.length)).toEqual([1, 4, 5, 0, 2, 3]);
        expect(order.depthAt(3)).toBe(-3);
    });

    test("sorts long lists the way a stable sort does, for few layers, many depths and nearest first", () => {
        const order = new DepthOrder(), slots = Array.from({length: DEPTHS}, (_, slot) => slot);
        for (const depths of [slots.map(slot => slot * LARGE_STEP % LAYERS), slots.map(slot => slot * LARGE_STEP % DEPTHS), slots]) {
            fill(order, depths);
            expect(sortedSlots(order, DEPTHS)).toEqual(stablySortedSlots(depths));
        }
    });

    test("starts over each frame, whatever the last one held", () => {
        const order = new DepthOrder();
        fill(order, [1, 2, 3]);
        fill(order, [4, 4]);
        expect(order.isBackToFront).toBe(true);
        fill(order, [1, 2]);
        expect(sortedSlots(order, 2)).toEqual([1, 0]);
    });
});
