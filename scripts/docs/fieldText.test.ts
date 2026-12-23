import {describe, expect, test} from "../../src/engine/testing/harness";
import {roundedNumber} from "../../docs/scripts/stage/fieldText";

describe("the values in the list of a world", () => {
    test("a number has as many digits as its size makes useful", () => {
        expect([1234.56, 26.04, 3.14159, 0.066, 7].map(roundedNumber)).toEqual(["1235", "26", "3.14", "0.07", "7"]);
        expect([-0.001, -14.25].map(roundedNumber)).toEqual(["0", "-14.3"]);
    });
});
