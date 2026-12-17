import {describe, expect, test} from "../../../engine/testing/harness";
import {parseBlueprintFile} from "../../../engine/blueprints/blueprintFile";
import {withAddedNodes} from "./blueprintNodeEdits";
import {blueprintLayoutOf, NODE_FOOTER_HEIGHT, NODE_HEADER_HEIGHT, NODE_WIDTH, PIN_ROW_HEIGHT, PROVISIONAL_BODY_ROWS} from "./blueprintLayout";
import {reportFor, sampleState} from "./blueprintTestGraph";

describe("blueprint node layout", () => {
    test("a reported node has a header and one row per pin, inputs on the left edge and outputs on the right", () => {
        const state = sampleState();
        const layout = blueprintLayoutOf(parseBlueprintFile(state), reportFor(state));
        const print = layout.byId.get("print")!;
        expect([print.rect, print.title, print.reported]).toEqual([{x: 240, y: 0, width: NODE_WIDTH, height: NODE_HEADER_HEIGHT + 2 * PIN_ROW_HEIGHT + NODE_FOOTER_HEIGHT}, "debug.print", true]);
        expect(print.pins.map(pin => [pin.end.pin, pin.row, pin.anchor])).toEqual([
            ["in", 0, {x: 240, y: NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT / 2}],
            ["value", 1, {x: 240, y: NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT * 3 / 2}],
            ["then", 0, {x: 240 + NODE_WIDTH, y: NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT / 2}],
        ]);
        expect(layout.wires.map(wire => [wire.link, wire.from, wire.to, wire.type])).toEqual([
            [["tick.then", "print.in"], layout.byId.get("tick")!.pins[0].anchor, print.pins[0].anchor, "exec"],
            [["add.value", "print.value"], layout.byId.get("add")!.pins[2].anchor, print.pins[1].anchor, "number"],
        ]);
    });

    test("a node the report does not know yet is provisional: titled by its type, with no pins, and its wires meet its header", () => {
        const state = sampleState();
        const added = withAddedNodes(state, [{type: "math.round", at: [400, 0], values: {}}]);
        const linked = {...added.state, links: [["add.value", "round1.value"]]};
        const layout = blueprintLayoutOf(parseBlueprintFile(linked), reportFor(state));
        const round = layout.byId.get("round1")!;
        expect([round.title, round.pins, round.reported, round.rect.height]).toEqual(["math.round", [], false, NODE_HEADER_HEIGHT + PROVISIONAL_BODY_ROWS * PIN_ROW_HEIGHT + NODE_FOOTER_HEIGHT]);
        expect(layout.wires[0].to).toEqual({x: 400, y: NODE_HEADER_HEIGHT / 2});
    });
});
