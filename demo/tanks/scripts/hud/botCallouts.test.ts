import {describe, expect, test} from "@jsengine/engine/testing";
import {SEEN_BOT_STYLES_DOCUMENT} from "../progress/saveDocuments";
import {firstUnseenStyle} from "./botCallouts";

const STYLES = [{name: "rusher"}, {name: "flanker"}, {name: "sniper"}];
const RUSHER = 0;
const FLANKER = 1;
const SNIPER = 2;
const NONE = -1;
const FIRST_VERSION = 1;
const LATER_VERSION = 2;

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

    test("read back the seen styles they save", () => {
        const seen = new Set(["rusher", "heavy"]);
        expect(SEEN_BOT_STYLES_DOCUMENT.read(JSON.parse(JSON.stringify(SEEN_BOT_STYLES_DOCUMENT.write!(seen))), FIRST_VERSION)).toEqual(seen);
    });

    test("refuse damaged seen styles", () => {
        const damaged: readonly unknown[] = [undefined, null, 3, [], {}, {styles: "rusher"}, {styles: [1]}];
        expect(damaged.map(data => SEEN_BOT_STYLES_DOCUMENT.read(data, FIRST_VERSION))).toEqual(damaged.map(() => undefined));
        expect(SEEN_BOT_STYLES_DOCUMENT.read({styles: []}, LATER_VERSION)).toBe(undefined);
    });
});
