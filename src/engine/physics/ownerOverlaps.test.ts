import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import {ColliderParts} from "./colliderParts";
import {ownerOverlapsShape, ownersOverlap} from "./ownerOverlaps";
import {OwnerSlots} from "./ownerSlots";
import {ShapeRecords} from "./shapeRecords";

const GENERATION = 1;
const QUERY = 0, ONE_QUERY = 1;
const RADIUS = 1;

function ownersWithSpheres(xsPerOwner: readonly (readonly number[])[]): {slots: OwnerSlots, parts: ColliderParts} {
    const slots = new OwnerSlots(), parts = new ColliderParts();
    xsPerOwner.forEach((xs, i) => {
        const slot = slots.acquire(makeEntityHandle(i + 1, GENERATION));
        for (const x of xs) {
            const part = parts.add(slot);
            parts.setSphere(part, x, 0, 0, RADIUS);
            slots.include(slot, parts.bounds, part);
        }
    });
    parts.groupByOwner(slots);
    return {slots, parts};
}

describe("ownersOverlap", () => {
    test("a compound touches another owner when any one of its parts does", () => {
        const {slots, parts} = ownersWithSpheres([[0, 10], [11.5], [5]]);
        expect(ownersOverlap(parts, slots, 0, 1)).toBe(true);
        expect(ownersOverlap(parts, slots, 1, 0)).toBe(true);
    });

    test("an owner inside a compound's gap touches none of its parts", () => {
        const {slots, parts} = ownersWithSpheres([[0, 10], [11.5], [5]]);
        expect(ownersOverlap(parts, slots, 0, 2)).toBe(false);
        expect(ownersOverlap(parts, slots, 2, 0)).toBe(false);
    });
});

describe("ownerOverlapsShape", () => {
    test("tests a query shape against every part of the owner", () => {
        const {slots, parts} = ownersWithSpheres([[0, 10]]);
        const query = new ShapeRecords(ONE_QUERY);
        query.setAabb(QUERY, 10.5, -1, -1, 12, 1, 1);
        expect(ownerOverlapsShape(parts, slots, 0, query, QUERY)).toBe(true);
        query.setAabb(QUERY, 3, -1, -1, 7, 1, 1);
        expect(ownerOverlapsShape(parts, slots, 0, query, QUERY)).toBe(false);
    });
});
