import {describe, expect, test} from "../../engine/testing/harness";
import {blueprintFileText, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import type {BlueprintDocument, BlueprintNode} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintPaletteEntry, BlueprintReport} from "../../editor/project/blueprintReportApi";
import {compareText} from "../generate/projectSources";
import {blueprintFixtureText} from "./blueprintFixtures";
import {BLUEPRINT_DOCUMENT_SUBJECT, blueprintReportOf, UNKNOWN_NODE_CATEGORY} from "./blueprintReport";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";

const PATH = "blueprints/flow.blueprint.json";
const GENERATED_FILE = "generated/blueprints/flow.ts";
const CATALOG = engineBlueprintCatalog(["jump", "moveUp"], ["scenes/next.scene.json"]);
const FLOW_TEXT = blueprintFixtureText("flow");

function report(text: string = FLOW_TEXT): BlueprintReport {
    return blueprintReportOf(text, PATH, CATALOG);
}

function nodeOf(reported: BlueprintReport, id: string) {
    return reported.nodes.find(node => node.id === id);
}

function pinNamesOf(reported: BlueprintReport, id: string): string[] {
    return nodeOf(reported, id)?.pins.map(pin => `${pin.direction} ${pin.name} ${pin.type}`) ?? [];
}

function entryTitled(reported: BlueprintReport, title: string): BlueprintPaletteEntry | undefined {
    return reported.palette.find(entry => entry.title === title);
}

function flowWith(change: (document: BlueprintDocument) => BlueprintDocument): string {
    return blueprintFileText(change(parseBlueprintFile(FLOW_TEXT, PATH)));
}

function withNodes(document: BlueprintDocument, nodes: readonly BlueprintNode[]): BlueprintDocument {
    return {...document, nodes: [...document.nodes, ...nodes]};
}

describe("blueprint report", () => {
    test("each node carries its resolved pins, a sequence as many outputs as its count, and the graph compiles to its generated file", () => {
        const reported = report();
        expect(reported.problems).toEqual([]);
        expect(reported.generatedFile).toBe(GENERATED_FILE);
        expect(reported.nodes.map(node => node.id)).toEqual(parseBlueprintFile(FLOW_TEXT, PATH).nodes.map(node => node.id));
        expect(pinNamesOf(reported, "steps")).toEqual(["in in exec", "out then0 exec", "out then1 exec", "out then2 exec"]);
        expect(pinNamesOf(reported, "limit")).toEqual(["out value integer"]);
        expect(nodeOf(reported, "limit")).toEqual({id: "limit", title: "Get Variable limit", category: "Variables", pins: [{name: "value", direction: "out", type: "integer"}]});
        expect(nodeOf(reported, "increment")?.pins.find(pin => pin.name === "b")).toEqual({name: "b", direction: "in", type: "number", fallback: 0});
        expect(reported.nodeMap.some(lines => lines.nodeId === "first" && lines.firstLine <= lines.lastLine)).toBe(true);
    });

    test("the palette offers one entry per variable, input action, scene and field, with the setting filled in", () => {
        const reported = report();
        expect(entryTitled(reported, "Get Variable count")).toEqual({title: "Get Variable count", category: "Variables", type: "variable.get", values: {variable: "count"}});
        expect(entryTitled(reported, "Set Variable limit")?.values).toEqual({variable: "limit"});
        expect(entryTitled(reported, "Action Step moveUp")).toEqual({title: "Action Step moveUp", category: "Input", type: "input.actionStep", values: {action: "moveUp"}});
        expect(entryTitled(reported, "Action Pressed jump")?.values).toEqual({action: "jump"});
        expect(entryTitled(reported, "Load Scene scenes/next.scene.json")?.values).toEqual({scene: "scenes/next.scene.json"});
        expect(entryTitled(reported, "Get Field LocalPosition.xyz")?.values).toEqual({field: "LocalPosition.xyz"});
        expect(entryTitled(reported, "Get Field Counter.count")?.values).toEqual({field: "Counter.count"});
        expect(entryTitled(reported, "Sequence")).toEqual({title: "Sequence", category: "Flow", type: "flow.sequence", values: {}});
        expect(entryTitled(reported, "Branch")?.values).toEqual({});
    });

    test("the palette leaves out settings that would not resolve, and is sorted by category, then title", () => {
        const reported = report();
        expect(entryTitled(reported, "Set Field LocalPosition.xyz")).toBe(undefined);
        expect(entryTitled(reported, "Set Field Counter.count")?.values).toEqual({field: "Counter.count"});
        expect(entryTitled(reported, "Get Resource Field LocalPosition.xyz")).toBe(undefined);
        const sorted = [...reported.palette].sort((a, b) => compareText(a.category, b.category) || compareText(a.title, b.title));
        expect(reported.palette).toEqual(sorted);
        expect(report().palette).toEqual(reported.palette);
    });

    test("a node of no known type, or with a setting that does not resolve, has no pins, and its problems name it", () => {
        const text = flowWith(document => withNodes(document, [
            {id: "mystery", type: "flow.nope", at: [0, 0], values: {}},
            {id: "lost", type: "variable.get", at: [0, 0], values: {variable: "missing"}},
        ]));
        const reported = report(text);
        expect(nodeOf(reported, "mystery")).toEqual({id: "mystery", title: "flow.nope", category: UNKNOWN_NODE_CATEGORY, pins: []});
        expect(nodeOf(reported, "lost")).toEqual({id: "lost", title: "Get Variable missing", category: "Variables", pins: []});
        expect(reported.problems.map(problem => problem.nodeId)).toEqual(["mystery", "lost"]);
        expect(reported.problems.every(problem => !("path" in problem))).toBe(true);
        expect(reported.nodeMap).toEqual([]);
        expect(pinNamesOf(reported, "steps").length).toBe(4);
    });

    test("graph problems carry no node id", () => {
        const reported = report(flowWith(document => ({...document, component: {...document.component, name: "counter"}})));
        expect(reported.problems.length).toBe(1);
        expect(reported.problems[0].subject).toBe("component.name");
        expect("nodeId" in reported.problems[0]).toBe(false);
    });

    test("text that does not parse reports its parse error as one graph problem, and nothing else", () => {
        const reported = report("{\"format\": ");
        expect(reported.palette).toEqual([]);
        expect(reported.nodes).toEqual([]);
        expect(reported.nodeMap).toEqual([]);
        expect(reported.generatedFile).toBe(GENERATED_FILE);
        expect(reported.problems.length).toBe(1);
        expect(reported.problems[0].subject).toBe(BLUEPRINT_DOCUMENT_SUBJECT);
        expect(reported.problems[0].message.includes("is not valid JSON")).toBe(true);
        expect("nodeId" in reported.problems[0]).toBe(false);
    });
});
