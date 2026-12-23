import {describe, expect, test} from "../../../engine/testing/harness";
import {nodePositionOf, nodeValuesOf} from "./blueprintGraphJson";

describe("blueprint graph JSON helpers", () => {
    test("a node without a position sits at the origin and one without values has none", () => {
        expect([nodePositionOf({id: "a", type: "t"}), nodeValuesOf({id: "a", type: "t"})]).toEqual([[0, 0], {}]);
    });
});
