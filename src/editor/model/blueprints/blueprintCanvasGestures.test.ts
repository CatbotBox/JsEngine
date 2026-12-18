import {describe, expect, test} from "../../../engine/testing/harness";
import {parseBlueprintFile} from "../../../engine/blueprints/blueprintFile";
import {beyondSlop, marqueeSelection, movedPositions, pinTargetOf, startPositions} from "./blueprintCanvasGestures";
import {blueprintLayoutOf} from "./blueprintLayout";
import {nodeSelection} from "./blueprintSelection";
import {reportFor, sampleState, TEST_TEXT_MEASURE} from "./blueprintTestGraph";

describe("blueprint canvas gesture helpers", () => {
    test("a drag starts once the pointer leaves the click slop", () => {
        expect([beyondSlop({x: 0, y: 0}, {x: 2, y: 2}, 3), beyondSlop({x: 0, y: 0}, {x: 3, y: 0}, 3)]).toEqual([false, true]);
    });

    test("moved positions are the start positions plus the drag, in whole graph units", () => {
        const state = sampleState();
        const layout = blueprintLayoutOf(parseBlueprintFile(state), reportFor(state), TEST_TEXT_MEASURE);
        const start = startPositions(layout, ["print", "missing"]);
        expect([...movedPositions(start, 10.4, -5.6)]).toEqual([["print", [250, -6]]]);
        expect(pinTargetOf(layout, {nodeId: "print", pin: "value"}, "in")?.pin.type).toBe("any");
        expect(pinTargetOf(layout, {nodeId: "print", pin: "value"}, "out")).toBeUndefined();
    });

    test("a marquee replaces the selection, or extends it with Shift", () => {
        const base = nodeSelection(["tick"]);
        expect([marqueeSelection(base, "replace", ["add"]).nodes, marqueeSelection(base, "extend", ["add", "tick"]).nodes]).toEqual([["add"], ["tick", "add"]]);
    });
});
