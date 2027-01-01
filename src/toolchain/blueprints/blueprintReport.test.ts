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

    test("the palette offers one entry per variable, input action, scene and field, with the setting filled in, its browse path and the pins a node of it has", () => {
        const reported = report();
        const values = (title: string) => entryTitled(reported, title)?.values, path = (title: string) => entryTitled(reported, title)?.path;
        expect(entryTitled(reported, "Get Variable limit")).toEqual({
            title: "Get Variable limit", category: "Variables", type: "variable.get", values: {variable: "limit"}, pins: [...nodeOf(reported, "limit")!.pins], path: ["Variables", "Get Variable", "limit"],
        });
        expect(entryTitled(reported, "Action Step moveUp")).toEqual({
            title: "Action Step moveUp", category: "Input", type: "input.actionStep", values: {action: "moveUp"}, pins: [{name: "then", direction: "out", type: "exec"}], path: ["Input", "Action Step", "moveUp"],
        });
        expect([values("Load Scene scenes/next.scene.json"), path("Load Scene scenes/next.scene.json")]).toEqual([{scene: "scenes/next.scene.json"}, ["Scene", "Load Scene", "scenes/next.scene.json"]]);
        expect([values("Get Field LocalPosition.xyz"), path("Get Field LocalPosition.xyz")]).toEqual([{field: "LocalPosition.xyz"}, ["Fields", "Get Field", "LocalPosition", "xyz"]]);
        expect([values("Set Field Counter.count"), path("Set Field Counter.count")]).toEqual([{field: "Counter.count"}, ["Fields", "Set Field", "Counter", "count"]]);
        expect([values("Sequence"), path("Sequence")]).toEqual([{}, ["Flow", "Sequence"]]);
        expect(pinTexts(entryTitled(reported, "Sequence")?.pins)).toEqual(["in in exec", "out then0 exec", "out then1 exec"]);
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
        expect(entryTitled(reported, "Get Resource Field LocalPosition.xyz")).toBe(undefined);
        expect(entryTitled(reported, "Set Resource Field LocalPosition.xyz")).toBe(undefined);
        expect(entryTitled(reported, "Add To Resource Field PhysicsSettings.sleepingEnabled")).toBe(undefined);
        expect(entryTitled(reported, "Set Resource Field PhysicsSettings.sleepingEnabled")?.path).toEqual(["Fields", "Set Resource Field", "PhysicsSettings", "sleepingEnabled"]);
        expect(entryTitled(reported, "Resource Changed LocalPosition.xyz")).toBe(undefined);
        expect(entryTitled(reported, "Resource Changed PhysicsSettings.sleepingEnabled")?.path).toEqual(["Events", "Resource Changed", "PhysicsSettings", "sleepingEnabled"]);
        const sorted = [...reported.palette].sort((a, b) => compareText(a.category, b.category) || compareText(a.title, b.title));
        expect(reported.palette).toEqual(sorted);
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

    test("a predicted graph's Raycast is reported as a warning while the graph still compiles, and a graph problem is an error without a node id", () => {
        const predicted = flowWith(document => withNodes({...document, settings: {...document.settings, predicted: true}}, [RAYCAST_NODE]));
        const warned = report(predicted);
        expect(warned.problems.map(({nodeId, subject, severity}) => ({nodeId, subject, severity}))).toEqual([{nodeId: "ray", subject: "settings.predicted", severity: "warning"}]);
        expect(warned.nodeMap.length > 0).toBe(true);
        const broken = report(flowWith(document => ({...document, component: {...document.component, name: "counter"}})));
        expect(broken.problems.map(problem => [problem.subject, problem.severity, "nodeId" in problem])).toEqual([["component.name", "error", false]]);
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
        expect(reported.problems[0].severity).toBe("error");
        expect("nodeId" in reported.problems[0]).toBe(false);
    });
});
