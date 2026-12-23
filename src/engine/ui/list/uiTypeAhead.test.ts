import {describe, expect, test} from "../../testing/harness";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {typeAheadMatch} from "./uiTypeAhead";

const FRUITS = ["Apple", "avocado", "Banana", "blueberry", "Cherry"];
const APPLE = 0;
const AVOCADO = 1;
const BANANA = 2;
const BLUEBERRY = 3;
const CHERRY = 4;

describe("type-ahead", () => {
    test("a first letter jumps to the next option starting with it, case-insensitively, wrapping past the end", () => {
        expect(typeAheadMatch(FRUITS, "b", APPLE)).toBe(BANANA);
        expect(typeAheadMatch(FRUITS, "a", APPLE)).toBe(AVOCADO);
        expect(typeAheadMatch(FRUITS, "a", AVOCADO)).toBe(APPLE);
        expect(typeAheadMatch(FRUITS, "c", NO_ROW_INDEX)).toBe(CHERRY);
    });

    test("repeating one letter cycles through the options it starts", () => {
        expect(typeAheadMatch(FRUITS, "bb", BANANA)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "bbb", BLUEBERRY)).toBe(BANANA);
    });

    test("a longer prefix keeps the current option while it still matches and otherwise finds the next one that does", () => {
        expect(typeAheadMatch(FRUITS, "bl", BANANA)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "blu", BLUEBERRY)).toBe(BLUEBERRY);
        expect(typeAheadMatch(FRUITS, "av", APPLE)).toBe(AVOCADO);
        expect(typeAheadMatch(FRUITS, "zz", APPLE)).toBe(NO_ROW_INDEX);
        expect(typeAheadMatch([], "a", NO_ROW_INDEX)).toBe(NO_ROW_INDEX);
    });
});
