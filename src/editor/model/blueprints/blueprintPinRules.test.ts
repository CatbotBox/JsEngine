import {describe, expect, test} from "../../../engine/testing/harness";
import type {BlueprintReportPin} from "../../project/blueprintReportApi";
import {checkConnection, linkAccepts} from "./blueprintPinRules";
import type {BlueprintPinTarget} from "./blueprintPinRules";

function target(nodeId: string, name: string, direction: "in" | "out", type: string): BlueprintPinTarget {
    const pin: BlueprintReportPin = {name, direction, type};
    return {end: {nodeId, pin: name}, pin};
}

describe("blueprint pin compatibility, as the compiler checks it", () => {
    test("execution links only to execution, equal types link, any input takes data, integer widens to number, and a pending entity goes nowhere but entity to pending", () => {
        const cases: readonly [string, string][] = [
            ["exec", "exec"], ["exec", "number"], ["number", "exec"], ["number", "number"], ["string", "number"], ["vec2", "any"],
            ["integer", "number"], ["number", "integer"], ["entity", "pendingEntity"], ["pendingEntity", "entity"], ["pendingEntity", "pendingEntity"], ["pendingEntity", "any"],
        ];
        expect(cases.map(([from, to]) => linkAccepts(from, to))).toEqual([true, false, false, true, false, true, true, false, true, false, true, false]);
    });

    test("a link from either end goes output to input, and execution links are the execution kind", () => {
        const check = checkConnection(target("print", "in", "in", "exec"), target("tick", "then", "out", "exec"), []);
        expect(check).toEqual({kind: "accepted", connection: {from: {nodeId: "tick", pin: "then"}, to: {nodeId: "print", pin: "in"}, kind: "exec"}});
    });

    test("refusals say why: the same node, two inputs, mismatched types, and a cycle", () => {
        const reasonOf = (a: BlueprintPinTarget, b: BlueprintPinTarget, links: readonly (readonly [string, string])[] = []): string | undefined => {
            const check = checkConnection(a, b, links);
            return check.kind === "refused" ? check.reason : undefined;
        };
        expect(reasonOf(target("add", "value", "out", "number"), target("add", "a", "in", "number"))).toBe("add cannot link to itself");
        expect(reasonOf(target("a", "x", "in", "number"), target("b", "y", "in", "number"))).toBe("a.x and b.y are both inputs; a link goes from an output to an input");
        expect(reasonOf(target("flag", "value", "out", "boolean"), target("add", "a", "in", "number"))).toBe("add.a takes number, and flag.value gives boolean");
        expect(reasonOf(target("tick", "then", "out", "exec"), target("add", "a", "in", "number"))).toBe("add.a takes number, and tick.then gives execution");
        expect(reasonOf(target("second", "value", "out", "number"), target("first", "a", "in", "number"), [["first.value", "second.a"]])).toBe("second already follows first, so this link would make a cycle");
    });
});
