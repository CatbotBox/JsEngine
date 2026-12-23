import {describe, expect, test} from "@jsengine/engine/testing";
import {gained, noLifetimeStats} from "./lifetimeStats";

describe("lifetime stats", () => {
    test("start at zero", () => {
        expect(Object.values(noLifetimeStats()).every(total => total === 0)).toBe(true);
    });

    test("add what a count gained and nothing when it starts over", () => {
        expect([gained(3, 5), gained(5, 5), gained(5, 0)]).toEqual([2, 0, 0]);
    });
});
