import {describe, expect, test} from "../../engine/testing/harness";
import {expectProblems, graphDocument, occurrences} from "../testing/blueprintGraphs";
import type {GraphLink, GraphNode} from "../testing/blueprintGraphs";
import {compileBlueprintFixture} from "./blueprintFixtures";
import {blueprintNodeTitle} from "./blueprintNodeLabels";
import {blueprintPaletteOf} from "./blueprintPalette";
import {BlueprintScope} from "./blueprintScope";
import {settingKindsOf} from "./blueprintSettingKinds";
import {compileBlueprint} from "./compileBlueprint";
import type {CompiledBlueprint} from "./compileBlueprint";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";
import {COUNT_NODE, FIRST_NODE, FOR_EACH_NODE} from "./nodes/queries";

const PATH = "blueprints/seeker.blueprint.json";
const ONE_OCCURRENCE = 1;

const SEEN = [{name: "seen", type: "integer", default: 0}];

function graph(nodes: readonly GraphNode[], links: readonly GraphLink[]): CompiledBlueprint {
    return compileBlueprint(graphDocument({name: "Seeker", variables: SEEN, nodes, links}, PATH), engineBlueprintCatalog([]), PATH);
}

describe("query node problems", () => {
    test("a filter naming an unknown component, a resource, a component twice or one in both lists names the node and each component", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["loop", "query.forEach", {with: ["Velocty", "LocalPosition", "LocalPosition"], without: ["PhysicsSettings", "LocalPosition"]}],
        ], [["tick.then", "loop.in"]]);
        expectProblems(compiled, [
            {nodeId: "loop", subject: "Velocty", message: /no component is named Velocty.*Velocity/},
            {nodeId: "loop", subject: "LocalPosition", message: /^LocalPosition is listed twice in with$/},
            {nodeId: "loop", subject: "PhysicsSettings", message: /^PhysicsSettings is a resource; query\.forEach filters entities by their components$/},
            {nodeId: "loop", subject: "LocalPosition", message: /^LocalPosition is in both with and without, so no entity matches$/},
        ]);
    });

    test("an empty or missing with, a with or without that is not a list of names and an includeDisabled that is not true or false name the value key", () => {
        const compiled = graph([
            ["empty", "query.count", {with: []}],
            ["missing", "query.first"],
            ["text", "query.forEach", {with: "Velocity"}],
            ["flagged", "query.count", {with: ["Velocity"], includeDisabled: "yes"}],
            ["excluding", "query.count", {with: ["Velocity"], without: "Sleeping"}],
        ], []);
        expectProblems(compiled, [
            {nodeId: "empty", subject: "values.with", message: /^names at least one component the entities must have$/},
            {nodeId: "missing", subject: "values.with", message: /^names components as a list of names, got nothing$/},
            {nodeId: "text", subject: "values.with", message: /^names components as a list of names, got "Velocity"$/},
            {nodeId: "flagged", subject: "values.includeDisabled", message: /^is true or false, got "yes"$/},
            {nodeId: "excluding", subject: "values.without", message: /^names components as a list of names, got "Sleeping"$/},
        ]);
    });

    test("the entity and index of a loop reach only its body, not the nodes after completed", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["loop", "query.forEach", {with: ["Velocity"]}],
            ["say", "debug.print"],
        ], [["tick.then", "loop.in"], ["loop.completed", "say.in"], ["loop.entity", "say.value"]]);
        expectProblems(compiled, [{nodeId: "say", subject: "say.value", message: /reads loop\.entity, which loop gives only to nodes that run after it on the same execution path/}]);
    });
});

describe("query nodes", () => {
    test("the palette offers each node per component under Queries, made with that one component, with its pins", () => {
        const palette = blueprintPaletteOf(new BlueprintScope(graphDocument({name: "Seeker"}, PATH), engineBlueprintCatalog([]), PATH));
        const entryOf = (type: string) => palette.find(entry => entry.type === type && JSON.stringify(entry.values) === JSON.stringify({with: ["Velocity"]}));
        const shown = [FOR_EACH_NODE, COUNT_NODE, FIRST_NODE].map(definition => entryOf(definition.type)).map(entry => ({
            title: entry?.title, category: entry?.category, path: entry?.path, pins: entry?.pins.map(pin => `${pin.direction} ${pin.name}: ${pin.type}`),
        }));
        expect(shown).toEqual([
            {title: "For Each With Velocity", category: "Queries", path: ["Queries", "For Each With", "Velocity"], pins: ["in in: exec", "out body: exec", "out completed: exec", "out entity: entity", "out index: integer"]},
            {title: "Count With Velocity", category: "Queries", path: ["Queries", "Count With", "Velocity"], pins: ["out count: integer"]},
            {title: "First With Velocity", category: "Queries", path: ["Queries", "First With", "Velocity"], pins: ["out entity: entity", "out found: boolean"]},
        ]);
        expect(palette.some(entry => entry.type === FOR_EACH_NODE.type && JSON.stringify(entry.values).includes("PhysicsSettings"))).toBe(false);
        expect(palette.some(entry => entry.type === FOR_EACH_NODE.type && JSON.stringify(entry.values) === JSON.stringify({with: ["Seeker"]}))).toBe(true);
    });

    test("a node's title names its with and without components, and its filter settings are component lists and a flag", () => {
        expect(blueprintNodeTitle(FOR_EACH_NODE, {with: ["Velocity", "LocalPosition"], without: ["Sleeping"], includeDisabled: true})).toBe("For Each With Velocity, LocalPosition Without Sleeping");
        expect(blueprintNodeTitle(COUNT_NODE, {with: []})).toBe("Count With");
        expect([...settingKindsOf(FIRST_NODE)]).toEqual([["with", "components"], ["without", "components"], ["includeDisabled", "flag"]]);
    });

    test("nodes with the same filter share one query whatever order its components are listed in, and graph functions share one per module", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["loop", "query.forEach", {with: ["Velocity", "LocalPosition"]}],
            ["total", "query.count", {with: ["LocalPosition", "Velocity"]}],
            ["store", "field.set", {field: "Seeker.seen"}],
        ], [["tick.then", "loop.in"], ["loop.body", "store.in"], ["total.count", "store.value"]]);
        expect(compiled.problems).toEqual([]);
        expect(occurrences(compiled.source, "this.createEntityQuery([LocalPosition, Velocity])")).toBe(ONE_OCCURRENCE);
        expect(occurrences(compileBlueprintFixture("queries").source, "new WorldQueries(")).toBe(ONE_OCCURRENCE);
    });

    test("a loop with no body runs only what follows completed", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["loop", "query.forEach", {with: ["Velocity"]}],
            ["say", "debug.print", {value: "done"}],
        ], [["tick.then", "loop.in"], ["loop.completed", "say.in"]]);
        expect(compiled.problems).toEqual([]);
        expect([compiled.source.includes(".archetypes"), compiled.source.includes("createEntityQuery([Velocity])"), compiled.source.includes("console.log(\"done\");")]).toEqual([false, false, true]);
    });
});
