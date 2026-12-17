import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import {freshNodeId, nodeIdOf, nodesOf, nodeTypeOf, nodeValuesOf, pinReference} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {identifierProblem, parametersIn} from "./blueprintParameterEdits";
import type {BlueprintParameterList} from "./blueprintParameterEdits";
import {takenNodeIdsOf} from "./blueprintNodeEdits";
import {allNodesOf, withNodesChanged} from "./blueprintPinEdits";
import {functionsOf} from "./blueprintShownGraph";

export type BlueprintFunctionSide = "inputs" | "outputs";

export const FUNCTION_ENTRY_TYPE = "function.entry";
export const FUNCTION_RETURN_TYPE = "function.return";
export const FUNCTION_CALL_TYPE = "function.call";
export const FUNCTION_SETTING = "function";
export const FUNCTION_SIDES: readonly BlueprintFunctionSide[] = ["inputs", "outputs"];

const FRESH_FUNCTION_BASE = "function";
const FIRST_FRESH_NUMBER = 1;
const ENTRY_NODE_AT = [0, 0];
const RETURN_NODE_AT = [320, 0];
const NOT_EXPORTED = false;
const EXEC_THEN = "then";
const EXEC_IN = "in";
const FRESH_PARAMETER_BASES: Readonly<Record<BlueprintFunctionSide, string>> = {inputs: "input", outputs: "output"};
const HOLDER_TYPES: Readonly<Record<BlueprintFunctionSide, string>> = {inputs: FUNCTION_ENTRY_TYPE, outputs: FUNCTION_RETURN_TYPE};

export function functionNamed(state: BlueprintState, name: string): SceneJsonObject | undefined {
    return functionsOf(state).find(each => each.name === name);
}

export function calledFunctionOf(node: SceneJsonObject): string | undefined {
    const called = nodeValuesOf(node)[FUNCTION_SETTING];
    return nodeTypeOf(node) === FUNCTION_CALL_TYPE && typeof called === "string" ? called : undefined;
}

export function functionNameProblem(state: BlueprintState, name: string, renamedFromOrUndefined?: string): string | undefined {
    const problem = identifierProblem(name);
    if (problem !== undefined) return problem;
    if (name !== renamedFromOrUndefined && functionNamed(state, name) !== undefined) return `A function named ${name} already exists`;
    return undefined;
}

export function freshFunctionName(state: BlueprintState): string {
    for (let number = FIRST_FRESH_NUMBER; ; number++) {
        const name = `${FRESH_FUNCTION_BASE}${number}`;
        if (functionNameProblem(state, name) === undefined) return name;
    }
}

function withFunctions(state: BlueprintState, functions: readonly SceneJsonObject[]): BlueprintState {
    return {...state, functions: [...functions]};
}

function withFunctionChanged(state: BlueprintState, name: string, change: (graphFunction: SceneJsonObject) => SceneJsonObject): BlueprintState {
    return withFunctions(state, functionsOf(state).map(each => each.name === name ? change(each) : each));
}

export function withFunction(state: BlueprintState, name: string): BlueprintState {
    if (functionNameProblem(state, name) !== undefined) return state;
    const taken = takenNodeIdsOf(state), entry = freshNodeId(FUNCTION_ENTRY_TYPE, taken);
    const exit = freshNodeId(FUNCTION_RETURN_TYPE, taken.add(entry));
    const nodes = [{id: entry, type: FUNCTION_ENTRY_TYPE, at: [...ENTRY_NODE_AT], values: {}}, {id: exit, type: FUNCTION_RETURN_TYPE, at: [...RETURN_NODE_AT], values: {}}];
    const links = [[pinReference({nodeId: entry, pin: EXEC_THEN}), pinReference({nodeId: exit, pin: EXEC_IN})]];
    return withFunctions(state, [...functionsOf(state), {name, exported: NOT_EXPORTED, inputs: [], outputs: [], nodes, links}]);
}

export function withRenamedFunction(state: BlueprintState, from: string, to: string): BlueprintState {
    if (from === to || functionNamed(state, from) === undefined || functionNameProblem(state, to, from) !== undefined) return state;
    const renamed = withFunctionChanged(state, from, graphFunction => ({...graphFunction, name: to}));
    return withNodesChanged(renamed, node => calledFunctionOf(node) === from ? {...node, values: {...nodeValuesOf(node), [FUNCTION_SETTING]: to}} : node);
}

export function withoutFunction(state: BlueprintState, name: string): BlueprintState {
    if (functionNamed(state, name) === undefined) return state;
    return withFunctions(state, functionsOf(state).filter(each => each.name !== name));
}

export function withFunctionExported(state: BlueprintState, name: string, exported: boolean): BlueprintState {
    return withFunctionChanged(state, name, graphFunction => ({...graphFunction, exported}));
}

export function functionParameterList(name: string, side: BlueprintFunctionSide): BlueprintParameterList {
    const graphFunctionOf = (state: BlueprintState): SceneJsonObject | undefined => functionNamed(state, name);
    return {
        freshNameBase: FRESH_PARAMETER_BASES[side],
        parametersOf: state => parametersIn(graphFunctionOf(state)?.[side]),
        withParameters: (state, parameters) => withFunctionChanged(state, name, graphFunction => ({...graphFunction, [side]: [...parameters]})),
        takenNamesOf: state => FUNCTION_SIDES.flatMap(each => parametersIn(graphFunctionOf(state)?.[each])).map(parameter => String(parameter.name)),
        holdersOf: state => {
            const graphFunction = graphFunctionOf(state);
            const own = graphFunction === undefined ? [] : nodesOf(graphFunction).filter(node => nodeTypeOf(node) === HOLDER_TYPES[side]);
            return new Set([...own, ...allNodesOf(state).filter(node => calledFunctionOf(node) === name)].map(nodeIdOf));
        },
    };
}
