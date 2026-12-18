import {describe, expect, test} from "../../../engine/testing/harness";
import {parseBlueprintFile} from "../../../engine/blueprints/blueprintFile";
import type {BlueprintReport} from "../../project/blueprintReportApi";
import {withAddedNodes} from "./blueprintNodeEdits";
import {blueprintLayoutOf, NODE_FOOTER_HEIGHT, NODE_HEADER_HEIGHT, PIN_ROW_HEIGHT, PROVISIONAL_BODY_ROWS} from "./blueprintLayout";
import {MAX_NODE_WIDTH, MIN_NODE_WIDTH, nodeWidthOf} from "./blueprintNodeWidths";
import {nodesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {DRAW_NODE_AT, reportFor, sampleState, TEST_TEXT_MEASURE} from "./blueprintTestGraph";

const LONG_TITLE = "Get Resource Field Demo2dConfig.playerStepXUnits";
const WIDE_TITLE = "Action Step movePlayerRight";
const LONG_PIN = "someVeryLongInputPinName";
const SHOWN_LABEL = "a fairly long label";
const LITERAL_GAP_CHARACTERS = 1;

function drawnWith(label: string, linked: readonly string[][]): BlueprintState {
    const sample = sampleState();
    return {...sample, nodes: [...nodesOf(sample), {id: "draw", type: "debug.draw", at: [...DRAW_NODE_AT], values: {label}}], links: linked.map(link => [...link])};
}

function renamed(report: BlueprintReport, nodeId: string, title: string): BlueprintReport {
    return {...report, nodes: report.nodes.map(node => node.id === nodeId ? {...node, title} : node)};
}

describe("blueprint node layout", () => {
    test("a reported node has a header and one row per pin, inputs on the left edge and outputs on the right", () => {
        const state = sampleState();
        const layout = blueprintLayoutOf(parseBlueprintFile(state), reportFor(state), TEST_TEXT_MEASURE);
        const print = layout.byId.get("print")!;
        expect([print.rect, print.title, print.reported]).toEqual([{x: 240, y: 0, width: MIN_NODE_WIDTH, height: NODE_HEADER_HEIGHT + 2 * PIN_ROW_HEIGHT + NODE_FOOTER_HEIGHT}, "debug.print", true]);
        expect(print.pins.map(pin => [pin.end.pin, pin.row, pin.anchor])).toEqual([
            ["in", 0, {x: 240, y: NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT / 2}],
            ["value", 1, {x: 240, y: NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT * 3 / 2}],
            ["then", 0, {x: 240 + MIN_NODE_WIDTH, y: NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT / 2}],
        ]);
        expect(layout.wires.map(wire => [wire.link, wire.from, wire.to, wire.type])).toEqual([
            [["tick.then", "print.in"], layout.byId.get("tick")!.pins[0].anchor, print.pins[0].anchor, "exec"],
            [["add.value", "print.value"], layout.byId.get("add")!.pins[2].anchor, print.pins[1].anchor, "number"],
        ]);
    });

    test("a node is as wide as its title or its longest row of pin labels in the look's characters, within the least and most widths", () => {
        const state = sampleState();
        const report = renamed(renamed(reportFor(state), "tick", WIDE_TITLE), "print", LONG_TITLE);
        const layout = blueprintLayoutOf(parseBlueprintFile(state), report, TEST_TEXT_MEASURE);
        const tick = layout.byId.get("tick")!, print = layout.byId.get("print")!;
        const tickWidth = (WIDE_TITLE.length + TEST_TEXT_MEASURE.titleMarginCharacters) * TEST_TEXT_MEASURE.graphUnitsPerCharacter;
        expect([tick.rect.width, print.rect.width, layout.byId.get("add")!.rect.width]).toEqual([tickWidth, MAX_NODE_WIDTH, MIN_NODE_WIDTH]);
        expect([tick.pins[0].anchor.x, layout.wires[0].from.x, print.pins.find(pin => pin.end.pin === "then")!.anchor.x]).toEqual([tickWidth, tickWidth, 240 + MAX_NODE_WIDTH]);
        const pins = [{name: LONG_PIN, direction: "in" as const, type: "number"}, {name: "result", direction: "out" as const, type: "number"}];
        const rowWidth = (LONG_PIN.length + "result".length + TEST_TEXT_MEASURE.pinLabelsMarginCharacters) * TEST_TEXT_MEASURE.graphUnitsPerCharacter;
        expect(nodeWidthOf("Add", pins, TEST_TEXT_MEASURE)).toBe(rowWidth);
    });

    test("an unlinked input's shown value widens its node so it never runs into the outputs, and a linked input's value does not count", () => {
        const widthOf = (state: BlueprintState): number => blueprintLayoutOf(parseBlueprintFile(state), reportFor(state), TEST_TEXT_MEASURE).byId.get("draw")!.rect.width;
        const labelRow = "label".length + JSON.stringify(SHOWN_LABEL).length + LITERAL_GAP_CHARACTERS + TEST_TEXT_MEASURE.pinLabelsMarginCharacters;
        expect([widthOf(drawnWith(SHOWN_LABEL, [])), widthOf(drawnWith(SHOWN_LABEL, [["add.value", "draw.label"]])), widthOf(drawnWith("", []))])
            .toEqual([labelRow * TEST_TEXT_MEASURE.graphUnitsPerCharacter, MIN_NODE_WIDTH, MIN_NODE_WIDTH]);
    });

    test("a node the report does not know yet is provisional: titled by its type, with no pins, and its wires meet its header", () => {
        const state = sampleState();
        const added = withAddedNodes(state, [{type: "math.round", at: [400, 0], values: {}}]);
        const linked = {...added.state, links: [["add.value", "round1.value"]]};
        const layout = blueprintLayoutOf(parseBlueprintFile(linked), reportFor(state), TEST_TEXT_MEASURE);
        const round = layout.byId.get("round1")!;
        expect([round.title, round.pins, round.reported, round.rect.height]).toEqual(["math.round", [], false, NODE_HEADER_HEIGHT + PROVISIONAL_BODY_ROWS * PIN_ROW_HEIGHT + NODE_FOOTER_HEIGHT]);
        expect(layout.wires[0].to).toEqual({x: 400, y: NODE_HEADER_HEIGHT / 2});
    });
});
