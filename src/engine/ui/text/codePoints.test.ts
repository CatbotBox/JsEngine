import {describe, expect, test} from "../../testing/harness";
import {storeCodePoints, textOfCodePoints} from "./codePoints";

const LONG_LENGTH = 5_000;

describe("textOfCodePoints", () => {
    test("gives long texts back as they were, with letters of two units anywhere", () => {
        const text = Array.from({length: LONG_LENGTH}, (_, index) => index % 3 === 0 ? "😀" : "a").join(""), codePoints: number[] = [];
        storeCodePoints(text, codePoints);
        expect(codePoints.length).toBe(LONG_LENGTH);
        expect(textOfCodePoints(codePoints, 0, LONG_LENGTH) === text).toBe(true);
        expect([textOfCodePoints(codePoints, 1022, 1027), textOfCodePoints(codePoints, 2, 2)]).toEqual(["a😀aa😀", ""]);
    });
});
