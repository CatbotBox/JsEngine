import {describe, expect, test} from "@jsengine/engine/testing";
import {namesWithRoom} from "./nameRoom";
import type {NamedSpot} from "./nameRoom";

const OWN_DISTANCE = -1;
const MANY = 12;

function spot(x: number, y: number, distance: number = Math.hypot(x, y), isShown = false): NamedSpot {
    return {x, y, halfWidthUnits: 3, distance, isShown};
}

const OWN = spot(0, 0, OWN_DISTANCE);

function shownOf(others: readonly NamedSpot[], mostShown: number = MANY): boolean[] {
    const shown = namesWithRoom([...others, OWN], mostShown);
    return [OWN, ...others].map(each => shown.has(each));
}

describe("namesWithRoom", () => {
    test("names apart from each other are all shown, but no more than asked for, nearest first", () => {
        expect(shownOf([spot(20, 0), spot(10, 0), spot(30, 0)])).toEqual([true, true, true, true]);
        expect(shownOf([spot(20, 0), spot(10, 0), spot(30, 0)], 2)).toEqual([true, false, true, false]);
    });

    test("a name that would cover a nearer name or a nearer character is hidden, and your own never is", () => {
        expect(shownOf([spot(4, 0)])).toEqual([true, false]);
        expect(shownOf([spot(1, 3)])).toEqual([true, false]);
        expect(shownOf([spot(20, 0), spot(24, 0)])).toEqual([true, true, false]);
    });

    test("a hidden name covers nothing, so the one behind it can be shown", () => {
        expect(shownOf([spot(5, 0), spot(10, 0)])).toEqual([true, false, true]);
    });

    test("a name that is shown stays a little longer, so it doesn't flicker", () => {
        expect(shownOf([spot(5.8, 0, 5.8, false)])).toEqual([true, false]);
        expect(shownOf([spot(5.8, 0, 5.8, true)])).toEqual([true, true]);
    });
});
