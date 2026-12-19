import {describe, expect, test} from "../../engine/testing/harness";
import {blueprintFileText, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import type {BlueprintDocument, BlueprintNode} from "../../engine/blueprints/blueprintDocument";
import {isBlueprintReportResponse, severityOfReportProblem} from "../../editor/project/blueprintReportApi";
import type {BlueprintPaletteEntry, BlueprintReport, BlueprintReportPin} from "../../editor/project/blueprintReportApi";
import {compareText} from "../generate/projectSources";
import {blueprintFixtureText} from "./blueprintFixtures";
import {BLUEPRINT_DOCUMENT_SUBJECT, blueprintReportOf, UNKNOWN_NODE_CATEGORY} from "./blueprintReport";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";

const PATH = "blueprints/flow.blueprint.json";
const GENERATED_FILE = "generated/blueprints/flow.ts";
const CATALOG = engineBlueprintCatalog(["jump", "moveUp"], ["scenes/next.scene.json"]);
const FLOW_TEXT = blueprintFixtureText("flow");
const NO_KNOWN_PALETTE_KEY = undefined;
const STALE_PALETTE_KEY = "stale";
const RAYCAST_NODE: BlueprintNode = {id: "ray", type: "physics.raycast", at: [0, 0], values: {origin: [0, 1, 0], direction: [0, -1, 0], maxDistance: 10}};

function report(text: string = FLOW_TEXT): BlueprintReport {
    const reported = blueprintReportOf(text, PATH, CATALOG, NO_KNOWN_PALETTE_KEY);
    return {...reported, palette: reported.palette ?? []};
}

function pinTexts(pins: readonly BlueprintReportPin[] | undefined): string[] {
    return pins?.map(pin => `${pin.direction} ${pin.name} ${pin.type}`) ?? [];
}

function nodeOf(reported: BlueprintReport, id: string) {
    return reported.nodes.find(node => node.id === id);
}

function pinNamesOf(reported: BlueprintReport, id: string): string[] {
    return pinTexts(nodeOf(reported, id)?.pins);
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
        expect(entryTitled(reported, "Get Variable count")).toEqual({
            title: "Get Variable count", category: "Variables", type: "variable.get", values: {variable: "count"}, pins: [{name: "value", direction: "out", type: "number"}], path: ["Variables", "Get Variable", "count"],
        });
        expect(entryTitled(reported, "Set Variable limit")?.values).toEqual({variable: "limit"});
        expect(entryTitled(reported, "Action Step moveUp")).toEqual({
            title: "Action Step moveUp", category: "Input", type: "input.actionStep", values: {action: "moveUp"}, pins: [{name: "then", direction: "out", type: "exec"}], path: ["Input", "Action Step", "moveUp"],
        });
        expect(entryTitled(reported, "Action Pressed jump")?.values).toEqual({action: "jump"});
        expect(entryTitled(reported, "Load Scene scenes/next.scene.json")?.values).toEqual({scene: "scenes/next.scene.json"});
        expect(entryTitled(reported, "Get Field LocalPosition.xyz")?.values).toEqual({field: "LocalPosition.xyz"});
        expect(entryTitled(reported, "Get Field Counter.count")?.values).toEqual({field: "Counter.count"});
        expect(entryTitled(reported, "Sequence")?.values).toEqual({});
        expect(entryTitled(reported, "Branch")?.values).toEqual({});
    });

    test("each palette entry carries its browse path: category, kind, then the component and field or the chosen name, and the palette is ordered by path", () => {
        const reported = report();
        expect(entryTitled(reported, "Get Field LocalPosition.xyz")?.path).toEqual(["Fields", "Get Field", "LocalPosition", "xyz"]);
        expect(entryTitled(reported, "Get Field Counter.count")?.path).toEqual(["Fields", "Get Field", "Counter", "count"]);
        expect(entryTitled(reported, "Load Scene scenes/next.scene.json")?.path).toEqual(["Scene", "Load Scene", "scenes/next.scene.json"]);
        expect([entryTitled(reported, "Sequence")?.path, entryTitled(reported, "Branch")?.path]).toEqual([["Flow", "Sequence"], ["Flow", "Branch"]]);
        const categories = reported.palette.map(entry => {
            const [category] = entry.path!;
            return category;
        });
        expect(categories).toEqual([...categories].sort(compareText));
    });

    test("each palette entry carries the pins resolved for its values, like a node of it", () => {
        const reported = report();
        expect(entryTitled(reported, "Get Variable limit")?.pins).toEqual(nodeOf(reported, "limit")?.pins);
        expect(pinTexts(entryTitled(reported, "Sequence")?.pins)).toEqual(["in in exec", "out then0 exec", "out then1 exec"]);
        expect(pinTexts(entryTitled(reported, "Branch")?.pins)).toEqual(["in in exec", "in condition boolean", "out true exec", "out false exec"]);
        expect(reported.palette.every(entry => entry.pins.length > 0)).toBe(true);
    });

    test("a request naming the palette's key gets the key without the palette, and any other key gets both", () => {
        const sent = blueprintReportOf(FLOW_TEXT, PATH, CATALOG, NO_KNOWN_PALETTE_KEY);
        const kept = blueprintReportOf(FLOW_TEXT, PATH, CATALOG, sent.paletteKey);
        const stale = blueprintReportOf(FLOW_TEXT, PATH, CATALOG, STALE_PALETTE_KEY);
        expect([kept.paletteKey, "palette" in kept, kept.nodes]).toEqual([sent.paletteKey, false, sent.nodes]);
        expect([stale.paletteKey, stale.palette]).toEqual([sent.paletteKey, sent.palette]);
        const renamed = blueprintReportOf(flowWith(document => ({...document, variables: document.variables.map(variable => ({...variable, name: `${variable.name}2`}))})), PATH, CATALOG, sent.paletteKey);
        expect(renamed.paletteKey === sent.paletteKey || renamed.palette === undefined).toBe(false);
        expect("palette" in blueprintReportOf("{", PATH, CATALOG, blueprintReportOf("{", PATH, CATALOG, NO_KNOWN_PALETTE_KEY).paletteKey)).toBe(false);
    });

    test("the palette comes with the components a graph can require and the systems it can be ordered against, leaving out its own", () => {
        const own = {source: {module: "./flow", name: "Flow"}, blueprintPath: PATH};
        const catalog = {
            ...CATALOG,
            types: new Map([...CATALOG.types, ["Flow", {...own, name: "Flow", role: "component" as const, fields: new Map()}]]),
            systems: new Map([...CATALOG.systems, ["FlowSystem", {...own, groupOrUnknown: undefined}], ["ProjectSystem", {source: {module: "./project", name: "ProjectSystem"}, groupOrUnknown: undefined}]]),
        };
        const reported = blueprintReportOf(FLOW_TEXT, PATH, catalog, NO_KNOWN_PALETTE_KEY);
        const components = reported.components ?? [], systems = reported.systems ?? [];
        expect([components.includes("LocalPosition"), components.includes("Flow"), components.includes("PhysicsSettings"), components, [...components].sort(compareText)]).toEqual([true, false, false, components, components]);
        expect([systems.includes("MotionSystem"), systems.includes("ProjectSystem"), systems.includes("FlowSystem"), systems.includes("UiListSystem")]).toEqual([true, true, false, false]);
        expect("components" in blueprintReportOf(FLOW_TEXT, PATH, catalog, reported.paletteKey)).toBe(false);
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

    test("a predicted graph's Raycast is reported as a warning while the graph still compiles, and errors are marked as errors", () => {
        const predicted = flowWith(document => withNodes({...document, settings: {...document.settings, predicted: true}}, [RAYCAST_NODE]));
        const warned = report(predicted);
        expect(warned.problems.map(({nodeId, subject, severity}) => ({nodeId, subject, severity}))).toEqual([{nodeId: "ray", subject: "settings.predicted", severity: "warning"}]);
        expect(warned.nodeMap.length > 0).toBe(true);
        const broken = report(flowWith(document => ({...document, component: {...document.component, name: "counter"}})));
        expect(broken.problems.map(problem => problem.severity)).toEqual(["error"]);
        expect(report("{\"format\": ").problems.map(problem => problem.severity)).toEqual(["error"]);
    });

    test("a report's problem severities survive the trip through JSON, and a problem without one reads as an error", () => {
        const sent = report(flowWith(document => withNodes({...document, settings: {...document.settings, predicted: true}}, [RAYCAST_NODE])));
        const received: unknown = JSON.parse(JSON.stringify(sent));
        expect(isBlueprintReportResponse(received)).toBe(true);
        expect(isBlueprintReportResponse(received) ? received.problems.map(severityOfReportProblem) : []).toEqual(["warning"]);
        const unmarked = {...sent, problems: [{nodeId: "ray", subject: "settings.predicted", message: "an older project server sends no severity"}]};
        expect(isBlueprintReportResponse(unmarked)).toBe(true);
        expect(unmarked.problems.map(severityOfReportProblem)).toEqual(["error"]);
        expect(isBlueprintReportResponse({...sent, problems: [{subject: "component.name", message: "unknown", severity: "fatal"}]})).toBe(false);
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
