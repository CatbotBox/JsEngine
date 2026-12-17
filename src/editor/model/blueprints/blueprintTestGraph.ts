import {blueprintJsonText, migrateBlueprintJson} from "../../../engine/blueprints/blueprintFile";
import type {BlueprintPaletteEntry, BlueprintReport, BlueprintReportPin} from "../../project/blueprintReportApi";
import {nodeIdOf, nodesOf, nodeTypeOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import type {BlueprintTextMeasure} from "./blueprintNodeWidths";

export const GRAPH_PATH = "blueprints/mover.blueprint.json";

export const TEST_PINS: Readonly<Record<string, readonly BlueprintReportPin[]>> = {
    "event.tick": [{name: "then", direction: "out", type: "exec"}],
    "debug.print": [{name: "in", direction: "in", type: "exec"}, {name: "value", direction: "in", type: "any"}, {name: "then", direction: "out", type: "exec"}],
    "math.add": [{name: "a", direction: "in", type: "number", fallback: 0}, {name: "b", direction: "in", type: "number", fallback: 0}, {name: "value", direction: "out", type: "number"}],
    "math.round": [{name: "value", direction: "in", type: "number"}, {name: "rounded", direction: "out", type: "integer"}],
    "entity.self": [{name: "entity", direction: "out", type: "entity"}],
    "entity.flag": [{name: "value", direction: "out", type: "boolean"}],
    "variable.get": [{name: "value", direction: "out", type: "number"}],
};

export const TEST_TEXT_MEASURE: BlueprintTextMeasure = {graphUnitsPerCharacter: 10, titleMarginCharacters: 2, pinLabelsMarginCharacters: 6};

export const TEST_PALETTE_KEY = "test-palette";

export const TEST_PALETTE: readonly BlueprintPaletteEntry[] = [
    {title: "Tick", category: "Events", type: "event.tick", values: {}, pins: TEST_PINS["event.tick"]},
    {title: "Print", category: "Debug", type: "debug.print", values: {}, pins: TEST_PINS["debug.print"]},
    {title: "Add", category: "Math", type: "math.add", values: {}, pins: TEST_PINS["math.add"]},
    {title: "Round", category: "Math", type: "math.round", values: {}, pins: TEST_PINS["math.round"]},
    {title: "Self", category: "Entities", type: "entity.self", values: {}, pins: TEST_PINS["entity.self"]},
    {title: "Get amount", category: "Variables", type: "variable.get", values: {variable: "amount"}, pins: TEST_PINS["variable.get"]},
];

export function sampleState(): BlueprintState {
    return migrateBlueprintJson({
        format: "jsengine-blueprint",
        version: 1,
        component: {name: "Mover", category: "Blueprints", requires: [], includeDisabled: false},
        variables: [{name: "amount", type: "number", default: 1}],
        settings: {after: [], before: [], roles: "ClientAndServer", predicted: false},
        nodes: [
            {id: "tick", type: "event.tick", at: [0, 0], values: {}},
            {id: "print", type: "debug.print", at: [240, 0], values: {}},
            {id: "add", type: "math.add", at: [0, 160], values: {a: 2}},
            {id: "amount", type: "variable.get", at: [0, 320], values: {variable: "amount"}},
        ],
        links: [["tick.then", "print.in"], ["add.value", "print.value"]],
        functions: [],
        editorNote: "kept",
    });
}

export function sampleText(): string {
    return blueprintJsonText(sampleState());
}

export function reportFor(state: BlueprintState): BlueprintReport {
    const nodes = nodesOf(state).map(node => {
        const type = nodeTypeOf(node);
        return {id: nodeIdOf(node), title: type, category: "Test", pins: TEST_PINS[type] ?? []};
    });
    return {paletteKey: TEST_PALETTE_KEY, palette: TEST_PALETTE, nodes, problems: [], generatedFile: "", nodeMap: []};
}
