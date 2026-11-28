import {describe, expect, test} from "../testing/harness";
import {NO_DROPDOWN_SELECTION} from "./uiDropdownSelection";
import {extendedPrefix, isBlankText, TYPE_AHEAD_RESET_MS, typeAheadLive, typeAheadMatch} from "./uiDropdownTypeAhead";

const FRUITS = ["Apple", "avocado", "Banana", "blueberry", "Cherry"];
const APPLE = 0;
const AVOCADO = 1;
const BANANA = 2;
const BLUEBERRY = 3;
const CHERRY = 4;
const TYPED_AT_MS = 1000;

describe("type-ahead", () => {
    test("a first letter jumps to the next option starting with it, case-insensitively, wrapping past the end", () => {
        expect(typeAheadMatch(FRUITS, "b", APPLE)).toBe(BANANA);
        expect(typeAheadMatch(FRUITS, "a", APPLE)).toBe(AVOCADO);
        expect(typeAheadMatch(FRUITS, "a", AVOCADO)).toBe(APPLE);
        expect(typeAheadMatch(FRUITS, "c", NO_DROPDOWN_SELECTION)).toBe(CHERRY);
    });

    test("repeating one letter cycles through the options it starts", () => {
        expect(typeAheadMatch(FRUITS, "bb", BANANA)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "bbb", BLUEBERRY)).toBe(BANANA);
    });

    test("a longer prefix keeps the current option while it still matches and otherwise finds the next one that does", () => {
        expect(typeAheadMatch(FRUITS, "bl", BANANA)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "blu", BLUEBERRY)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "av", APPLE)).toBe(AVOCADO);
        expect(typeAheadMatch(FRUITS, "zz", APPLE)).toBe(NO_DROPDOWN_SELECTION);
        expect(typeAheadMatch([], "a", NO_DROPDOWN_SELECTION)).toBe(NO_DROPDOWN_SELECTION);
    });

    test("typing extends the lower-cased prefix until the reset timeout passes, then starts over", () => {
        expect(extendedPrefix("b", TYPED_AT_MS, TYPED_AT_MS + TYPE_AHEAD_RESET_MS - 1, "L")).toBe("bl");
        expect(extendedPrefix("b", TYPED_AT_MS, TYPED_AT_MS + TYPE_AHEAD_RESET_MS, "L")).toBe("l");
        expect([typeAheadLive("b", TYPED_AT_MS, TYPED_AT_MS + 1), typeAheadLive("", TYPED_AT_MS, TYPED_AT_MS + 1), typeAheadLive("b", TYPED_AT_MS, TYPED_AT_MS + TYPE_AHEAD_RESET_MS)])
            .toEqual([true, false, false]);
    });

    test("only whitespace counts as blank text", () => {
        expect([isBlankText(" "), isBlankText("\t"), isBlankText("a"), isBlankText(" a")]).toEqual([true, true, false, false]);
    });
});
