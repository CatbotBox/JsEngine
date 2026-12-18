import {describe, expect, test} from "../../../engine/testing/harness";
import {freshNodeId, nodePositionOf, nodeValuesOf, pinEndOf, pinReference, sameEnd, shortTypeOf} from "./blueprintGraphJson";

describe("blueprint graph JSON helpers", () => {
    test("a pin reference is the node id and pin joined by the separator, and reads back", () => {
        const end = {nodeId: "print1", pin: "value"};
        expect([pinReference(end), pinEndOf("print1.value"), sameEnd(pinEndOf(pinReference(end)), end)]).toEqual(["print1.value", end, true]);
    });

    test("new node ids are the type's last word with the first free number", () => {
        expect(shortTypeOf("event.tick")).toBe("tick");
        expect(shortTypeOf("ui.ValueChanged")).toBe("valueChanged");
        expect(shortTypeOf("...")).toBe("node");
        expect(freshNodeId("debug.print", new Set(["print1", "print2", "print4"]))).toBe("print3");
        expect(freshNodeId("math.add", new Set())).toBe("add1");
    });

    test("a node without a position sits at the origin and one without values has none", () => {
        expect([nodePositionOf({id: "a", type: "t"}), nodeValuesOf({id: "a", type: "t"})]).toEqual([[0, 0], {}]);
    });
});
