import {afterEach, beforeEach, expect} from "../../engine/testing/harness";
import type {BlueprintDocument} from "../../engine/blueprints/blueprintDocument";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {describeBlueprintProblem} from "../blueprints/blueprintProblems";
import type {CompiledBlueprint} from "../blueprints/compileBlueprint";

const NODE_SPACING = 240;
const NO_SOURCE = "";

export type GraphNode = readonly [id: string, type: string, values?: Readonly<Record<string, unknown>>];
export type GraphLink = readonly [from: string, to: string];

export interface GraphParameter {
    readonly name: string;
    readonly type: string;
}

export interface GraphVariable extends GraphParameter {
    readonly default: unknown;
}

export interface GraphFunction {
    readonly name: string;
    readonly exported?: boolean;
    readonly inputs?: readonly GraphParameter[];
    readonly outputs?: readonly GraphParameter[];
    readonly nodes: readonly GraphNode[];
    readonly links?: readonly GraphLink[];
}

export interface Graph {
    readonly name: string;
    readonly requires?: readonly string[];
    readonly includeDisabled?: boolean;
    readonly variables?: readonly GraphVariable[];
    readonly after?: readonly string[];
    readonly predicted?: boolean;
    readonly nodes?: readonly GraphNode[];
    readonly links?: readonly GraphLink[];
    readonly functions?: readonly GraphFunction[];
}

export interface ExpectedProblem {
    readonly nodeId?: string;
    readonly subject: string;
    readonly message: RegExp;
}

function placed(nodes: readonly GraphNode[]): object[] {
    return nodes.map(([id, type, values = {}], index) => ({id, type, at: [index * NODE_SPACING, 0], values}));
}

function graphJson({name, requires = [], includeDisabled = false, variables = [], after = [], predicted = false, nodes = [], links = [], functions = []}: Graph): object {
    return {
        format: BLUEPRINT_FILE_FORMAT,
        version: BLUEPRINT_FILE_VERSION,
        component: {name, category: "Tests", requires, includeDisabled},
        variables,
        settings: {after, before: [], roles: "ClientAndServer", predicted},
        nodes: placed(nodes),
        links,
        functions: functions.map(each => ({inputs: [], outputs: [], links: [], ...each, nodes: placed(each.nodes)})),
    };
}

export function graphText(graph: Graph): string {
    return JSON.stringify(graphJson(graph));
}

export function graphDocument(graph: Graph, path: string): BlueprintDocument {
    return parseBlueprintFile(graphJson(graph), path);
}

export function expectProblems(compiled: CompiledBlueprint, expected: readonly ExpectedProblem[]): void {
    expect(compiled.problems.map(({nodeId, subject}) => ({nodeId, subject}))).toEqual(expected.map(({nodeId, subject}) => ({nodeId, subject})));
    expect(compiled.problems.filter((problem, index) => !expected[index].message.test(problem.message)).map(describeBlueprintProblem)).toEqual([]);
    expect([compiled.source, compiled.nodeMap]).toEqual([NO_SOURCE, []]);
}

export function occurrences(text: string, part: string): number {
    return text.split(part).length - 1;
}

export function traceBlueprintsInEachTest(): void {
    let tracedBefore: boolean | undefined;

    beforeEach(() => {
        tracedBefore = globalThis.JSENGINE_BLUEPRINT_TRACE;
        globalThis.JSENGINE_BLUEPRINT_TRACE = true;
    });

    afterEach(() => {
        globalThis.JSENGINE_BLUEPRINT_TRACE = tracedBefore;
    });
}
