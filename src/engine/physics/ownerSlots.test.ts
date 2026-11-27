import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import {AABB_STRIDE} from "../datatypes/aabb";
import {NO_SLOT, OwnerSlots} from "./ownerSlots";
import {writeAabb} from "./shapes/aabb";

const FIRST_GENERATION = 1, NEXT_GENERATION = 2;
const MANY_OWNERS = 700;
const FAR_INDEX = 5000;

const owner = (index: number, generation: number = FIRST_GENERATION) => makeEntityHandle(index, generation);

function partBox(minX: number, maxX: number): Float64Array {
    const bounds = new Float64Array(AABB_STRIDE);
    writeAabb(bounds, 0, minX, 0, 0, maxX, 1, 1);
    return bounds;
}

describe("OwnerSlots", () => {
    test("owners get stable slots and the slot remembers its full handle", () => {
        const slots = new OwnerSlots();
        const a = slots.acquire(owner(10)), b = slots.acquire(owner(FAR_INDEX));
        expect([a, b]).toEqual([0, 1]);
        expect(slots.slotOf(owner(10))).toBe(a);
        expect(slots.slotOf(owner(FAR_INDEX))).toBe(b);
        expect(slots.entityOf[b]).toBe(owner(FAR_INDEX));
    });

    test("a recycled entity index does not inherit the old owner's slot", () => {
        const slots = new OwnerSlots();
        slots.acquire(owner(3));
        expect(slots.slotOf(owner(3, NEXT_GENERATION))).toBe(NO_SLOT);
    });

    test("a slot that gathered no parts is released and reused by the next owner", () => {
        const slots = new OwnerSlots();
        const kept = slots.acquire(owner(1)), dropped = slots.acquire(owner(2));
        slots.clearParts();
        slots.include(kept, partBox(0, 1), 0);
        slots.releaseEmpty();
        expect(slots.slotOf(owner(2))).toBe(NO_SLOT);
        expect(slots.isLive(dropped)).toBe(false);
        expect(slots.slotOf(owner(1))).toBe(kept);
        expect(slots.acquire(owner(3))).toBe(dropped);
    });

    test("a slot's box is the union of the parts it includes", () => {
        const slots = new OwnerSlots();
        const slot = slots.acquire(owner(1));
        slots.include(slot, partBox(0, 1), 0);
        slots.include(slot, partBox(4, 5), 0);
        expect(slots.partCount[slot]).toBe(2);
        expect(Array.from(slots.bounds.subarray(0, AABB_STRIDE))).toEqual([0, 0, 0, 5, 1, 1]);
    });

    test("grows past its initial capacity and lists live slots in order", () => {
        const slots = new OwnerSlots();
        for (let i = 1; i <= MANY_OWNERS; i++) slots.acquire(owner(i));
        slots.clearParts();
        for (let slot = 0; slot < MANY_OWNERS; slot += 2) slots.include(slot, partBox(0, 1), 0);
        slots.releaseEmpty();
        const live = new Int32Array(slots.capacity);
        const count = slots.liveSlotsInto(live);
        expect(count).toBe(MANY_OWNERS / 2);
        expect(Array.from(live.subarray(0, 3))).toEqual([0, 2, 4]);
    });
});
