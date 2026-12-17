import {describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {blueprintFixtureCatalog} from "./blueprintFixtures";
import {describeBlueprintProblem} from "./blueprintProblems";
import {compileBlueprint} from "./compileBlueprint";
import type {CompiledBlueprint} from "./compileBlueprint";

type GraphNode = readonly [id: string, type: string, values?: Readonly<Record<string, unknown>>];
type GraphLink = readonly [from: string, to: string];

interface GraphParameter {
    readonly name: string;
    readonly type: string;
}

interface GraphFunction {
    readonly name: string;
    readonly exported?: boolean;
    readonly inputs?: readonly GraphParameter[];
    readonly outputs?: readonly GraphParameter[];
    readonly nodes: readonly GraphNode[];
    readonly links?: readonly GraphLink[];
}

interface ExpectedProblem {
    readonly nodeId?: string;
    readonly subject: string;
    readonly message: RegExp;
}

const PATH = "blueprints/scorer.blueprint.json";
const NODE_SPACING = 240;
const NO_SOURCE = "";
const ENTRY: GraphNode = ["entry", "function.entry"];

function nodesOf(nodes: readonly GraphNode[]): object[] {
    return nodes.map(([id, type, values = {}], index) => ({id, type, at: [index * NODE_SPACING, 0], values}));
}

function graph(nodes: readonly GraphNode[], links: readonly GraphLink[], functions: readonly GraphFunction[] = []): CompiledBlueprint {
    const document = parseBlueprintFile({
        format: BLUEPRINT_FILE_FORMAT,
        version: BLUEPRINT_FILE_VERSION,
        component: {name: "Scorer", category: "Scoring", requires: ["LocalPosition"], includeDisabled: false},
        variables: [{name: "total", type: "number", default: 0}],
        settings: {after: [], before: [], roles: "ClientAndServer", predicted: false},
        nodes: nodesOf(nodes),
        links,
        functions: functions.map(each => ({...each, nodes: nodesOf(each.nodes), links: each.links ?? []})),
    }, PATH);
    return compileBlueprint(document, blueprintFixtureCatalog(), PATH);
}

function graphFunction(name: string, nodes: readonly GraphNode[], links: readonly GraphLink[] = []): GraphFunction {
    return {name, nodes: [ENTRY, ...nodes].map(([id, type, values]) => [`${name}${id}`, type, values] as const), links: links.map(([from, to]) => [`${name}${from}`, `${name}${to}`] as const)};
}

function expectProblems(compiled: CompiledBlueprint, expected: readonly ExpectedProblem[]): void {
    expect(compiled.problems.map(({nodeId, subject}) => ({nodeId, subject}))).toEqual(expected.map(({nodeId, subject}) => ({nodeId, subject})));
    const unexpectedMessages = compiled.problems.filter((problem, index) => !expected[index].message.test(problem.message)).map(describeBlueprintProblem);
    expect(unexpectedMessages).toEqual([]);
    expect(compiled.source).toBe(NO_SOURCE);
}

describe("compileBlueprint interop problems", () => {
    test("a Call Function node naming a missing project function names the key and a close match", () => {
        const compiled = graph([["tick", "event.tick"], ["call", "script.call", {function: "scripts/scoring#scaledPoint", points: 1}]], [["tick.then", "call.in"]]);
        expectProblems(compiled, [{nodeId: "call", subject: "scripts/scoring#scaledPoint", message: /names no exported project function that takes and gives only .*scripts\/scoring#scaledPoints/}]);
    });

    test("a Call Function node without a function names the setting", () => {
        const compiled = graph([["call", "script.call", {function: 3}]], []);
        expectProblems(compiled, [{nodeId: "call", subject: "values.function", message: /names an exported project function as "file#name", got 3/}]);
    });

    test("a call naming no graph function names it and a close match", () => {
        const compiled = graph([["tick", "event.tick"], ["call", "function.call", {function: "scor"}]], [["tick.then", "call.in"]], [graphFunction("score", [])]);
        expectProblems(compiled, [{nodeId: "call", subject: "scor", message: /no graph function is named scor; did you mean score\?/}]);
    });

    test("function entry and return nodes outside a function are refused", () => {
        const compiled = graph([["entry", "function.entry"], ["leave", "function.return"]], []);
        expectProblems(compiled, [
            {nodeId: "entry", subject: "function.entry", message: /function\.entry belongs in one of the graph's functions/},
            {nodeId: "leave", subject: "function.return", message: /function\.return belongs in one of the graph's functions/},
        ]);
    });

    test("an event inside a function and a node that needs the system are refused, naming the function", () => {
        const probe: GraphNode = ["Probe", "physics.raycast", {origin: [0, 0, 0], direction: [0, -1, 0], maxDistance: 10}];
        const compiled = graph([], [], [graphFunction("look", [["Tick", "event.tick"], probe], [["entry.then", "Probe.in"]])]);
        expectProblems(compiled, [{nodeId: "lookTick", subject: "event.tick", message: /event\.tick is an event, and events start execution in the graph's system, not in the function look/}]);
        const withoutEvent = graph([], [], [graphFunction("look", [probe, ["Say", "debug.print", {value: "hit"}]], [["entry.then", "Probe.in"], ["Probe.hit", "Say.in"]])]);
        expectProblems(withoutEvent, [{nodeId: "lookProbe", subject: "physics.raycast", message: /physics\.raycast needs the graph's system, so it works in the event graph, not in the function look/}]);
    });

    test("functions that call each other in a loop are refused", () => {
        const compiled = graph([], [], [
            graphFunction("ping", [["Call", "function.call", {function: "pong"}]], [["entry.then", "Call.in"]]),
            graphFunction("pong", [["Call", "function.call", {function: "ping"}]], [["entry.then", "Call.in"]]),
            graphFunction("solo", [["Call", "function.call", {function: "solo"}]], [["entry.then", "Call.in"]]),
        ]);
        expectProblems(compiled, [
            {subject: "functions[0]", message: /ping calls itself through ping -> pong -> ping; graph functions cannot recurse/},
            {subject: "functions[2]", message: /solo calls itself through solo -> solo/},
        ]);
    });

    test("a function needs exactly one entry node", () => {
        const compiled = graph([], [], [{name: "none", nodes: []}, graphFunction("twice", [["Again", "function.entry"]])]);
        expectProblems(compiled, [
            {subject: "functions[0].nodes", message: /none needs exactly one function\.entry node, and it has 0/},
            {subject: "functions[1].nodes", message: /twice needs exactly one function\.entry node, and it has 2/},
        ]);
    });

    test("function names, inputs and outputs that the module or its pins already use are refused", () => {
        const number = "number";
        const compiled = graph([], [], [
            graphFunction("Scorer", []),
            graphFunction("row", []),
            graphFunction("console", []),
            {...graphFunction("tally", []), inputs: [{name: "entity", type: number}, {name: "tally", type: number}, {name: "amount", type: number}], outputs: [{name: "then", type: number}, {name: "amount", type: number}]},
        ]);
        expectProblems(compiled, [
            {subject: "functions[0].name", message: /Scorer is already a name the graph's module uses/},
            {subject: "functions[1].name", message: /row is already a name the graph's module uses/},
            {subject: "functions[2].name", message: /console is a TypeScript keyword or a global the generated code uses/},
            {subject: "functions[3].inputs[0].name", message: /entity is taken; parameters cannot be named world, entity, in, then/},
            {subject: "functions[3].inputs[1].name", message: /tally is already the name of the graph's component, system or one of its functions/},
            {subject: "functions[3].outputs[0].name", message: /then is taken; outputs cannot be named in, then/},
            {subject: "functions[3].outputs[1].name", message: /amount is already one of tally's inputs/},
        ]);
    });

    test("a link inside a function to a node of the event graph names the function's link", () => {
        const compiled = graph([["say", "debug.print", {value: "hi"}]], [], [graphFunction("talk", [], [["entry.then", "say.in"]])]);
        expectProblems(compiled, [{nodeId: "talkentry", subject: "functions[0].links[0]", message: /talksay\.in names no node/}]);
    });

    test("custom events with a taken name, a bad parameter list or a reserved parameter name are refused", () => {
        const compiled = graph([
            ["scored", "event.custom", {event: "scored"}],
            ["again", "event.custom", {event: "scored"}],
            ["listed", "event.custom", {event: "listed", parameters: "points"}],
            ["reserved", "event.custom", {event: "reserved", parameters: [{name: "world", type: "number"}, {name: "kind", type: "colour"}]}],
            ["twice", "event.custom", {event: "twice", parameters: [{name: "points", type: "number"}, {name: "points", type: "integer"}]}],
            ["keyword", "event.custom", {event: "class"}],
        ], []);
        expectProblems(compiled, [
            {nodeId: "again", subject: "scored", message: /scored already declares an event raised by raiseScored; give this one another name/},
            {nodeId: "listed", subject: "values.parameters", message: /lists the event's parameters as \[\{"name", "type"\}\], got "points"/},
            {nodeId: "reserved", subject: "values.parameters[0].name", message: /world is taken/},
            {nodeId: "reserved", subject: "values.parameters[1]", message: /must be \{"name", "type"\} with a type of number/},
            {nodeId: "twice", subject: "values.parameters", message: /names the parameter points twice/},
            {nodeId: "keyword", subject: "values.event", message: /class is a TypeScript keyword/},
        ]);
    });

    test("raising an event a component does not declare names the component or the event and a close match", () => {
        const compiled = graph([
            ["scored", "event.custom", {event: "scored"}],
            ["unknownEvent", "event.raise", {event: "Scorer.score"}],
            ["unknownComponent", "event.raise", {event: "Scorr.scored"}],
            ["unnamed", "event.raise", {event: "Scorer"}],
        ], []);
        expectProblems(compiled, [
            {nodeId: "unknownEvent", subject: "Scorer.score", message: /Scorer has no custom event score; did you mean scored\?/},
            {nodeId: "unknownComponent", subject: "Scorr.scored", message: /no component is named Scorr; did you mean Scorer\?/},
            {nodeId: "unnamed", subject: "values.event", message: /names a custom event as "Component.event", got "Scorer"/},
        ]);
    });
});
