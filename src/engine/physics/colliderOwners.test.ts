import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import {ColliderOwners} from "./colliderOwners";

const FIRST_GENERATION = 1, NEXT_GENERATION = 2;
const FAR_INDEX = 100_000;

describe("ColliderOwners", () => {
    test("remembers the owner set for a collider, far entity indices included", () => {
        const owners = new ColliderOwners();
        const collider = makeEntityHandle(FAR_INDEX, FIRST_GENERATION), body = makeEntityHandle(7, FIRST_GENERATION);
        owners.setOwner(collider, body);
        expect(owners.ownerOf(collider)).toBe(body);
    });

    test("an unknown collider, or a recycled index, owns itself", () => {
        const owners = new ColliderOwners();
        const collider = makeEntityHandle(3, FIRST_GENERATION), recycled = makeEntityHandle(3, NEXT_GENERATION);
        expect(owners.ownerOf(collider)).toBe(collider);
        owners.setOwner(collider, makeEntityHandle(9, FIRST_GENERATION));
        expect(owners.ownerOf(recycled)).toBe(recycled);
    });
});
