import {describe, expect, test} from "../../engine/testing/harness";
import {graphDocument, occurrences} from "../testing/blueprintGraphs";
import type {Graph, GraphLink, GraphNode} from "../testing/blueprintGraphs";
import {blueprintFixtureCatalog} from "./blueprintFixtures";
import {compileBlueprint} from "./compileBlueprint";

const PATH = "blueprints/keeper.blueprint.json";
const HERTZ = "PhysicsSettings.contactHertz";
const UI_SCALE = "UiDisplaySettings.scale";
const SCRIPT_FUNCTION = "scripts/scoring#announce";
const DECLARE = "declaredResources";
const TICK: GraphNode = ["tick", "event.tick"];
const ADD_HERTZ: GraphNode = ["add", "resource.add", {field: HERTZ, value: 1}];

function sourceOf(graph: Omit<Graph, "name">): string {
    const compiled = compileBlueprint(graphDocument({name: "Keeper", ...graph}, PATH), blueprintFixtureCatalog(), PATH);
    expect(compiled.problems).toEqual([]);
    return compiled.source;
}

function declarationIn(graph: Omit<Graph, "name">): string | undefined {
    const source = sourceOf(graph);
    expect(occurrences(source, "onCreate(): void {")).toBe(1);
    return /if \(globalThis\.JSENGINE_BLUEPRINT_TRACE\) this\.declaredResources = (.*);/.exec(source)?.[1];
}

describe("the resources a graph's system declares", () => {
    test("a resource it reads, one it changes, and one it does both with counts as written", () => {
        const say: GraphNode = ["say", "debug.print"], read = (field: string): GraphNode => ["read", "resource.get", {field}];
        const links: GraphLink[] = [["tick.then", "add.in"], ["add.then", "say.in"], ["read.value", "say.value"]];
        expect(declarationIn({nodes: [TICK, ADD_HERTZ, read(UI_SCALE), say], links})).toBe("{reads: [UiDisplaySettings], writes: [PhysicsSettings]}");
        expect(declarationIn({nodes: [TICK, ADD_HERTZ, read(HERTZ), say], links})).toBe("{writes: [PhysicsSettings]}");
        expect(declarationIn({nodes: [["changed", "resource.changed", {field: HERTZ}], ["say", "debug.print", {value: "new"}]], links: [["changed.then", "say.in"]]})).toBe("{reads: [PhysicsSettings]}");
    });

    test("what the graph functions it calls use counts too, also through each other, and what no one calls does not", () => {
        const call = (id: string, name: string): GraphNode => [id, "function.call", {function: name}];
        const functions = [
            {name: "outer", nodes: [["outerEntry", "function.entry"], call("callInner", "inner")] as GraphNode[], links: [["outerEntry.then", "callInner.in"]] as GraphLink[]},
            {name: "inner", nodes: [["innerEntry", "function.entry"], ADD_HERTZ] as GraphNode[], links: [["innerEntry.then", "add.in"]] as GraphLink[]},
            {name: "unused", exported: true, nodes: [["unusedEntry", "function.entry"], ["set", "resource.set", {field: UI_SCALE, value: 1}]] as GraphNode[], links: [["unusedEntry.then", "set.in"]] as GraphLink[]},
        ];
        const graph = {nodes: [TICK, call("callOuter", "outer")], links: [["tick.then", "callOuter.in"]] as GraphLink[], functions};
        expect(declarationIn(graph)).toBe("{writes: [PhysicsSettings]}");
        expect(declarationIn({...graph, includeDisabled: true})).toBe("{writes: [PhysicsSettings]}");
    });

    test("a node on no execution path declares nothing, and neither does a graph without resource nodes", () => {
        const say: GraphNode = ["say", "debug.print", {value: "tick"}];
        expect(sourceOf({nodes: [TICK, say, ADD_HERTZ], links: [["tick.then", "say.in"]]}).includes(DECLARE)).toBe(false);
        expect(sourceOf({nodes: [TICK, say], links: [["tick.then", "say.in"]]}).includes(DECLARE)).toBe(false);
    });

    test("a graph that calls a script's function declares only a part, for the script may use more", () => {
        const tell: GraphNode = ["tell", "script.call", {function: SCRIPT_FUNCTION, message: "scored"}];
        expect(declarationIn({nodes: [TICK, ADD_HERTZ, tell], links: [["tick.then", "add.in"], ["add.then", "tell.in"]]})).toBe("{writes: [PhysicsSettings], isPartial: true}");
    });
});
