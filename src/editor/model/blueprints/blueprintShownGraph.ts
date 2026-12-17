import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import {nodeIdOf, nodesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";

export type BlueprintGraphName = string | null;

export interface BlueprintSnapshot {
    readonly state: BlueprintState;
    readonly graph: BlueprintGraphName;
}

export const EVENT_GRAPH: BlueprintGraphName = null;
export const EVENT_GRAPH_TITLE = "Event Graph";
export const NO_FUNCTION_INDEX = -1;

const GRAPH_PARTS = ["nodes", "links"] as const;

export function functionsOf(state: BlueprintState): readonly SceneJsonObject[] {
    return Array.isArray(state.functions) ? state.functions.filter(isSceneJsonObject) : [];
}

export function functionNamesOf(state: BlueprintState): readonly string[] {
    return functionsOf(state).map(each => String(each.name));
}

export function functionIndexOf(state: BlueprintState, graph: BlueprintGraphName): number {
    return graph === EVENT_GRAPH ? NO_FUNCTION_INDEX : functionsOf(state).findIndex(each => each.name === graph);
}

export function existingGraph(state: BlueprintState, graph: BlueprintGraphName): BlueprintGraphName {
    return functionIndexOf(state, graph) === NO_FUNCTION_INDEX ? EVENT_GRAPH : graph;
}

function withPart(object: SceneJsonObject, key: string, valueOrUndefined: SceneJsonValue | undefined): SceneJsonObject {
    if (valueOrUndefined !== undefined) return {...object, [key]: valueOrUndefined};
    return Object.fromEntries(Object.entries(object).filter(([each]) => each !== key));
}

export function swappedWithEventGraph(state: BlueprintState, graph: BlueprintGraphName): BlueprintState {
    const index = functionIndexOf(state, graph);
    if (index === NO_FUNCTION_INDEX) return state;
    const functions = functionsOf(state), shown = functions[index];
    let swapped: BlueprintState = state, slot = shown;
    for (const part of GRAPH_PARTS) {
        swapped = withPart(swapped, part, shown[part]);
        slot = withPart(slot, part, state[part]);
    }
    return {...swapped, functions: functions.map((each, at) => at === index ? slot : each)};
}

export function mapGraphs(state: BlueprintState, change: (graph: SceneJsonObject) => SceneJsonObject): BlueprintState {
    const changed = change(state);
    if (!Array.isArray(state.functions)) return changed;
    return {...changed, functions: functionsOf(changed).map(change)};
}

export function graphHolding(state: BlueprintState, nodeId: string): BlueprintGraphName | undefined {
    const holds = (graph: SceneJsonObject): boolean => nodesOf(graph).some(node => nodeIdOf(node) === nodeId);
    if (holds(state)) return EVENT_GRAPH;
    const holder = functionsOf(state).find(holds);
    return holder === undefined ? undefined : String(holder.name);
}
