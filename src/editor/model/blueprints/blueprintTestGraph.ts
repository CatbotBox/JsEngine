import {blueprintJsonText, migrateBlueprintJson} from "../../../engine/blueprints/blueprintFile";
import type {BlueprintPaletteEntry, BlueprintReport, BlueprintReportPin} from "../../project/blueprintReportApi";
import {nodeIdOf, nodesOf, nodeTypeOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";

export const GRAPH_PATH = "blueprints/mover.blueprint.json";

export const TEST_PINS: Readonly<Record<string, readonly BlueprintReportPin[]>> = {
    "event.tick": [{name: "then", direction: "out", type: "exec"}],
    "debug.print": [{name: "in", direction: "in", type: "exec"}, {name: "value", direction: "in", type: "any"}, {name: "then", direction: "out", type: "exec"}],
    "math.add": [{name: "a", direction: "in", type: "number", fallback: 0}, {name: "b", direction: "in", type: "number", fallback: 0}, {name: "value", direction: "out", type: "number"}],
    "math.round": [{name: "value", direction: "in", type: "number"}, {name: "rounded", direction: "out", type: "integer"}],
    "entity.self": [{name: "entity", direction: "out", type: "entity"}],
    "entity.flag": [{name: "value", direction: "out", type: "boolean"}],
};

export const TEST_PALETTE: readonly BlueprintPaletteEntry[] = [
    {title: "Tick", category: "Events", type: "event.tick", values: {}},
    {title: "Print", category: "Debug", type: "debug.print", values: {}},
    {title: "Add", category: "Math", type: "math.add", values: {}},
    {title: "Round", category: "Math", type: "math.round", values: {}},
    {title: "Self", category: "Entities", type: "entity.self", values: {}},
    {title: "Get amount", category: "Variables", type: "variable.get", values: {variable: "amount"}},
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
        const pins = type === "variable.get" ? [{name: "value", direction: "out" as const, type: "number"}] : TEST_PINS[type] ?? [];
        return {id: nodeIdOf(node), title: type, category: "Test", pins};
    });
    return {palette: TEST_PALETTE, nodes, problems: [], generatedFile: "", nodeMap: []};
}
