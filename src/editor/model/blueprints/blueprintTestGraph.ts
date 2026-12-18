import {blueprintJsonText, migrateBlueprintJson} from "../../../engine/blueprints/blueprintFile";
import type {BlueprintPaletteEntry, BlueprintReport, BlueprintReportPin} from "../../project/blueprintReportApi";
import {linksOf, nodeIdOf, nodesOf, nodeTypeOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import type {BlueprintTextMeasure} from "./blueprintNodeWidths";
import {allNodesOf} from "./blueprintPinEdits";

export const GRAPH_PATH = "blueprints/mover.blueprint.json";

export const TEST_PINS: Readonly<Record<string, readonly BlueprintReportPin[]>> = {
    "event.tick": [{name: "then", direction: "out", type: "exec"}],
    "debug.print": [{name: "in", direction: "in", type: "exec"}, {name: "value", direction: "in", type: "any"}, {name: "then", direction: "out", type: "exec"}],
    "math.add": [{name: "a", direction: "in", type: "number", fallback: 0}, {name: "b", direction: "in", type: "number", fallback: 0}, {name: "value", direction: "out", type: "number"}],
    "math.round": [{name: "value", direction: "in", type: "number"}, {name: "rounded", direction: "out", type: "integer"}],
    "entity.self": [{name: "entity", direction: "out", type: "entity"}],
    "entity.flag": [{name: "value", direction: "out", type: "boolean"}],
    "entity.hasComponent": [{name: "entity", direction: "in", type: "entity"}, {name: "has", direction: "out", type: "boolean"}],
    "query.count": [{name: "count", direction: "out", type: "integer"}],
    "variable.get": [{name: "value", direction: "out", type: "number"}],
    "function.entry": [{name: "then", direction: "out", type: "exec"}, {name: "points", direction: "out", type: "number"}],
    "function.return": [{name: "in", direction: "in", type: "exec"}, {name: "total", direction: "in", type: "number"}],
    "function.call": [{name: "in", direction: "in", type: "exec"}, {name: "points", direction: "in", type: "number"}, {name: "then", direction: "out", type: "exec"}],
    "event.custom": [{name: "then", direction: "out", type: "exec"}, {name: "points", direction: "out", type: "number"}],
    "event.raise": [{name: "in", direction: "in", type: "exec"}, {name: "points", direction: "in", type: "number"}, {name: "then", direction: "out", type: "exec"}],
    "debug.draw": [
        {name: "in", direction: "in", type: "exec"}, {name: "visible", direction: "in", type: "boolean"}, {name: "at", direction: "in", type: "vec2"}, {name: "label", direction: "in", type: "string"},
        {name: "times", direction: "in", type: "integer"}, {name: "sound", direction: "in", type: "audioClip"}, {name: "then", direction: "out", type: "exec"},
    ],
};

export const TEST_FUNCTION = "addPoints";

export const TEST_TEXT_MEASURE: BlueprintTextMeasure = {graphUnitsPerCharacter: 10, titleMarginCharacters: 2, pinLabelsMarginCharacters: 6};

export const TEST_PALETTE_KEY = "test-palette";

export const TEST_COMPONENTS: readonly string[] = ["Health", "LocalPosition", "Velocity"];

export const TEST_SYSTEMS: readonly string[] = ["MotionSystem", "SpawnerSystem"];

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

export const DRAW_NODE_AT: readonly [number, number] = [480, 160];

export function literalsText(): string {
    const sample = sampleState();
    return blueprintJsonText({...sample, nodes: [...nodesOf(sample), {id: "draw", type: "debug.draw", at: [...DRAW_NODE_AT], values: {}}]});
}

export const HAS_NODE_AT: readonly [number, number] = [480, 320];

export function picksText(): string {
    const sample = sampleState(), has = {id: "has", type: "entity.hasComponent", at: [...HAS_NODE_AT], values: {component: "Health"}};
    return blueprintJsonText({...sample, nodes: [...nodesOf(sample), {id: "draw", type: "debug.draw", at: [...DRAW_NODE_AT], values: {}}, has]});
}

export function queryText(): string {
    const sample = sampleState(), counted = {id: "counted", type: "query.count", at: [480, 0], values: {with: ["Health"]}};
    return blueprintJsonText({...sample, nodes: [...nodesOf(sample), counted]});
}

export function interopState(): BlueprintState {
    const sample = sampleState();
    return {
        ...sample,
        nodes: [
            ...nodesOf(sample),
            {id: "callAdd", type: "function.call", at: [480, 0], values: {function: TEST_FUNCTION, points: 3}},
            {id: "scored", type: "event.custom", at: [0, 480], values: {event: "scored", parameters: [{name: "points", type: "number"}]}},
            {id: "raise", type: "event.raise", at: [240, 480], values: {event: "Mover.scored", points: 1}},
        ],
        links: [...linksOf(sample).map(([from, to]) => [from, to]), ["print.then", "callAdd.in"], ["scored.then", "raise.in"], ["scored.points", "raise.points"]],
        functions: [{
            name: TEST_FUNCTION,
            exported: false,
            inputs: [{name: "points", type: "number"}],
            outputs: [{name: "total", type: "number"}],
            nodes: [
                {id: "addEntry", type: "function.entry", at: [0, 800], values: {}},
                {id: "double", type: "math.add", at: [240, 800], values: {b: 2}},
                {id: "added", type: "function.return", at: [480, 800], values: {total: 0}},
            ],
            links: [["addEntry.then", "added.in"], ["addEntry.points", "double.a"]],
        }],
    };
}

export function interopText(): string {
    return blueprintJsonText(interopState());
}

export function reportFor(state: BlueprintState): BlueprintReport {
    const nodes = allNodesOf(state).map(node => {
        const type = nodeTypeOf(node);
        return {id: nodeIdOf(node), title: type, category: "Test", pins: TEST_PINS[type] ?? []};
    });
    return {paletteKey: TEST_PALETTE_KEY, palette: TEST_PALETTE, components: TEST_COMPONENTS, systems: TEST_SYSTEMS, nodes, problems: [], generatedFile: "", nodeMap: []};
}
