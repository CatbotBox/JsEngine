import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import {ColliderParts} from "./colliderParts";
import {OwnerSlots} from "./ownerSlots";

const GENERATION = 1;
const MANY_PARTS = 1000;

describe("ColliderParts", () => {
    test("groups parts by owner slot, each owner's parts in gather order", () => {
        const slots = new OwnerSlots(), parts = new ColliderParts();
        const a = slots.acquire(makeEntityHandle(1, GENERATION)), b = slots.acquire(makeEntityHandle(2, GENERATION));
        const gathered = [b, a, b, a, a].map(slot => {
            const part = parts.add(slot);
            parts.setSphere(part, 0, 0, 0, 1);
            slots.include(slot, parts.bounds, part);
            return part;
        });
        parts.groupByOwner(slots);
        const partsOf = (slot: number) => Array.from(parts.byOwner.subarray(slots.firstPart[slot], slots.firstPart[slot] + slots.partCount[slot]));
        expect(partsOf(a)).toEqual([gathered[1], gathered[3], gathered[4]]);
        expect(partsOf(b)).toEqual([gathered[0], gathered[2]]);
    });

    test("grows keeping every part's owner, and clear starts the next gather empty", () => {
        const parts = new ColliderParts();
        for (let i = 0; i < MANY_PARTS; i++) parts.add(i);
        expect(parts.count).toBe(MANY_PARTS);
        expect(parts.ownerSlot[MANY_PARTS - 1]).toBe(MANY_PARTS - 1);
        parts.clear();
        expect(parts.add(0)).toBe(0);
    });
});
