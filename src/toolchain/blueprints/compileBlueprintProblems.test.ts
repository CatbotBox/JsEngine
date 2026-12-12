import {describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {describeBlueprintProblem} from "./blueprintProblems";
import {compileBlueprint} from "./compileBlueprint";
import type {CompiledBlueprint} from "./compileBlueprint";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";

type GraphNode = readonly [id: string, type: string, values?: Readonly<Record<string, unknown>>];
type GraphLink = readonly [from: string, to: string];

interface GraphOverrides {
    readonly requires?: readonly string[];
    readonly after?: readonly string[];
}

interface ExpectedProblem {
    readonly nodeId?: string;
    readonly subject: string;
    readonly message: RegExp;
}

const PATH = "blueprints/mover.blueprint.json";
const INPUT_ACTIONS = ["jump", "moveUp"];
const NODE_SPACING = 240;
const NO_SOURCE = "";

function graph(nodes: readonly GraphNode[], links: readonly GraphLink[], overrides: GraphOverrides = {}): CompiledBlueprint {
    const document = parseBlueprintFile({
        format: BLUEPRINT_FILE_FORMAT,
        version: BLUEPRINT_FILE_VERSION,
        component: {name: "Mover", category: "Movers", requires: overrides.requires ?? ["LocalPosition"], includeDisabled: true},
        variables: [{name: "speed", type: "number", default: 2}, {name: "label", type: "string", default: "mover"}],
        settings: {after: overrides.after ?? [], before: [], roles: "ClientAndServer", predicted: false},
        nodes: nodes.map(([id, type, values = {}], index) => ({id, type, at: [index * NODE_SPACING, 0], values})),
        links,
        functions: [],
    }, PATH);
    return compileBlueprint(document, engineBlueprintCatalog(INPUT_ACTIONS), PATH);
}

function expectProblems(compiled: CompiledBlueprint, expected: readonly ExpectedProblem[]): void {
    expect(compiled.problems.map(({path, nodeId, subject}) => ({path, nodeId, subject}))).toEqual(expected.map(({nodeId, subject}) => ({path: PATH, nodeId, subject})));
    const unexpectedMessages = compiled.problems.filter((problem, index) => !expected[index].message.test(problem.message)).map(describeBlueprintProblem);
    expect(unexpectedMessages).toEqual([]);
    expect(compiled.source).toBe(NO_SOURCE);
    expect(compiled.nodeMap).toEqual([]);
}

describe("compileBlueprint problems", () => {
    test("an unknown node type names the node, its type and a close match", () => {
        const compiled = graph([["tick", "event.tick"], ["nudge", "field.ad", {field: "LocalPosition.xyz", value: [1, 0, 0]}]], []);
        expectProblems(compiled, [{nodeId: "nudge", subject: "field.ad", message: /no node type is named field\.ad.*field\.add/}]);
    });

    test("an unknown field names the node, the field and the owner's fields", () => {
        const compiled = graph([["tick", "event.tick"], ["nudge", "field.add", {field: "LocalPosition.xyzw", value: [1, 0, 0]}]], [["tick.then", "nudge.in"]]);
        expectProblems(compiled, [{nodeId: "nudge", subject: "LocalPosition.xyzw", message: /LocalPosition has no field xyzw.*xyz/}]);
    });

    test("an unknown input action names the node, the action and a close match", () => {
        const compiled = graph([["step", "input.actionStep", {action: "jumpp"}], ["say", "debug.print", {value: "step"}]], [["step.then", "say.in"]]);
        expectProblems(compiled, [{nodeId: "step", subject: "jumpp", message: /no input action is named jumpp.*jump/}]);
    });

    test("an input action in a project with no input actions says how to add them", () => {
        const document = parseBlueprintFile({
            format: BLUEPRINT_FILE_FORMAT,
            version: BLUEPRINT_FILE_VERSION,
            component: {name: "Mover", category: "Movers", requires: [], includeDisabled: true},
            variables: [],
            settings: {after: [], before: [], roles: "ClientAndServer", predicted: false},
            nodes: [{id: "step", type: "input.actionStep", at: [0, 0], values: {action: "jump"}}],
            links: [],
            functions: [],
        }, PATH);
        expectProblems(compileBlueprint(document, engineBlueprintCatalog([]), PATH), [{nodeId: "step", subject: "jump", message: /no input actions; bind an InputMap asset/}]);
    });

    test("a link between mismatched pin types names the target node and both pins", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["label", "variable.get", {variable: "label"}],
            ["sum", "math.add"],
            ["store", "variable.set", {variable: "speed"}],
        ], [["tick.then", "store.in"], ["label.value", "sum.a"], ["sum.result", "store.value"]]);
        expectProblems(compiled, [{nodeId: "sum", subject: "sum.a", message: /takes number, and label\.value gives string/}]);
    });

    test("an unconnected required input names the node and the pin", () => {
        const compiled = graph([["tick", "event.tick"], ["place", "field.set", {field: "LocalPosition.xyz"}]], [["tick.then", "place.in"]]);
        expectProblems(compiled, [{nodeId: "place", subject: "place.value", message: /needs a link or a value in values\.value/}]);
    });

    test("a literal of the wrong type names the node and the value key", () => {
        const compiled = graph([["tick", "event.tick"], ["store", "variable.set", {variable: "speed", value: "fast"}]], [["tick.then", "store.in"]]);
        expectProblems(compiled, [{nodeId: "store", subject: "values.value", message: /value takes number, got "fast"/}]);
    });

    test("a link to a missing pin lists the pins the node has", () => {
        const compiled = graph([["tick", "event.tick"], ["say", "debug.print", {value: "hi"}]], [["tick.then", "say.input"]]);
        expectProblems(compiled, [{nodeId: "say", subject: "say.input", message: /debug\.print has no input named input; .*in.*value/}]);
    });

    test("a data cycle names a node on it and the whole loop", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["first", "math.add"],
            ["second", "math.add"],
            ["store", "variable.set", {variable: "speed"}],
        ], [["tick.then", "store.in"], ["first.result", "second.a"], ["second.result", "first.a"], ["second.result", "store.value"]]);
        expectProblems(compiled, [{nodeId: "first", subject: "first", message: /is part of a cycle: first -> second -> first/}]);
    });

    test("a second link out of one execution output is refused", () => {
        const compiled = graph([["tick", "event.tick"], ["one", "debug.print", {value: 1}], ["two", "debug.print", {value: 2}]], [["tick.then", "one.in"], ["tick.then", "two.in"]]);
        expectProblems(compiled, [{nodeId: "tick", subject: "tick.then", message: /already continues to one\.in/}]);
    });

    test("setting a field of a component the graph does not require is refused", () => {
        const compiled = graph([["tick", "event.tick"], ["grow", "field.set", {field: "LocalScale.xyz", value: [2, 2, 2]}]], [["tick.then", "grow.in"]]);
        expectProblems(compiled, [{nodeId: "grow", subject: "LocalScale.xyz", message: /LocalScale is not in component\.requires/}]);
    });

    test("a resource read through field.get points at resource.get", () => {
        const compiled = graph([["tick", "event.tick"], ["hertz", "field.get", {field: "PhysicsSettings.contactHertz"}], ["say", "debug.print"]], [["tick.then", "say.in"], ["hertz.value", "say.value"]]);
        expectProblems(compiled, [{nodeId: "hertz", subject: "PhysicsSettings.contactHertz", message: /PhysicsSettings is a resource; read it with resource\.get/}]);
    });

    test("graph-level problems name the key at fault and no node", () => {
        const compiled = graph([], [], {requires: ["LocalPositon"], after: ["MotionSytem"]});
        expectProblems(compiled, [
            {subject: "component.requires[0]", message: /no component is named LocalPositon.*LocalPosition/},
            {subject: "settings.after[0]", message: /no system is named MotionSytem.*MotionSystem/},
        ]);
    });

    test("an order setting naming a system in another group names the system and its group", () => {
        const compiled = graph([], [], {after: ["MotionSystem", "InputSystem", "BeforeTranslationSystemGroup"]});
        expectProblems(compiled, [
            {subject: "settings.after[1]", message: /^InputSystem runs in RootSystemGroup, but the graph's system runs in BeforeTranslationSystemGroup/},
            {subject: "settings.after[2]", message: /^BeforeTranslationSystemGroup runs in RootSystemGroup/},
        ]);
    });
});
