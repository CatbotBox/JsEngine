import {describe, expect, test} from "../../../engine/testing/harness";
import {parseBlueprintFile} from "../../../engine/blueprints/blueprintFile";
import {hitAt, nodesInRect} from "./blueprintHits";
import {blueprintLayoutOf, NODE_HEADER_HEIGHT, PIN_ROW_HEIGHT} from "./blueprintLayout";
import {MIN_NODE_WIDTH} from "./blueprintNodeWidths";
import {reportFor, sampleState, TEST_TEXT_MEASURE} from "./blueprintTestGraph";

const PIXEL_SCALE = {x: 1, y: 1};
const REACH = {pin: 6, wire: 4};

function sampleLayout() {
    const state = sampleState();
    return blueprintLayoutOf(parseBlueprintFile(state), reportFor(state), TEST_TEXT_MEASURE);
}

describe("blueprint hit tests", () => {
    test("a point near a pin's anchor hits the pin before the node under it", () => {
        const hit = hitAt(sampleLayout(), {x: 243, y: NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT * 3 / 2 + 2}, PIXEL_SCALE, REACH);
        expect(hit.kind === "pin" ? [hit.node.id, hit.pin.end.pin] : hit.kind).toEqual(["print", "value"]);
    });

    test("a point inside a node's rect hits the node, one near a wire hits the wire, and anything else is empty", () => {
        const layout = sampleLayout();
        const node = hitAt(layout, {x: 300, y: 5}, PIXEL_SCALE, REACH);
        expect(node.kind === "node" ? node.node.id : node.kind).toBe("print");
        const execWire = layout.wires[0];
        const middle = {x: (execWire.from.x + execWire.to.x) / 2, y: (execWire.from.y + execWire.to.y) / 2 + 3};
        const wire = hitAt(layout, middle, PIXEL_SCALE, REACH);
        expect(wire.kind === "wire" ? wire.wire.link : wire.kind).toEqual(["tick.then", "print.in"]);
        expect(hitAt(layout, {x: 1000, y: 1000}, PIXEL_SCALE, REACH).kind).toBe("empty");
    });

    test("the same UI reach covers more graph units where UI units are larger, as cells are", () => {
        const layout = sampleLayout();
        const nearPrintInput = {x: 240 - 30, y: NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT / 2};
        expect(hitAt(layout, nearPrintInput, PIXEL_SCALE, REACH).kind).toBe("wire");
        expect(hitAt(layout, nearPrintInput, {x: 0.1, y: 0.05}, REACH).kind).toBe("pin");
    });

    test("a marquee selects every node its rect touches", () => {
        expect(nodesInRect(sampleLayout(), {x: MIN_NODE_WIDTH - 10, y: -10, width: 60, height: 200})).toEqual(["tick", "print", "add"]);
    });
});
