import {describe, expect, test} from "@jsengine/engine/testing";
import {firstUnseenStyle} from "./botCallouts";

const STYLES = [{name: "rusher"}, {name: "flanker"}, {name: "sniper"}];
const RUSHER = 0;
const FLANKER = 1;
const SNIPER = 2;
const NONE = -1;

describe("bot callouts", () => {
    test("introduce the present styles one by one in the config's order", () => {
        const present = new Set([SNIPER, FLANKER]);
        expect(firstUnseenStyle(STYLES, present, new Set())).toBe(FLANKER);
        expect(firstUnseenStyle(STYLES, present, new Set(["flanker"]))).toBe(SNIPER);
        expect(firstUnseenStyle(STYLES, present, new Set(["flanker", "sniper"]))).toBe(NONE);
        expect(firstUnseenStyle(STYLES, new Set([RUSHER]), new Set(["flanker"]))).toBe(RUSHER);
    });

    test("have nothing to show without bots", () => {
        expect(firstUnseenStyle(STYLES, new Set(), new Set())).toBe(NONE);
    });
});
