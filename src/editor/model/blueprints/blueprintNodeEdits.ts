import type {BlueprintNodePosition} from "../../../engine/blueprints/blueprintDocument";
import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import {freshNodeId, linksOf, nodeIdOf, nodesOf, nodeValuesOf, pinEndOf, roundedPosition, withLinks, withNodes} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";

export interface NewBlueprintNode {
    readonly type: string;
    readonly at: BlueprintNodePosition;
    readonly values: SceneJsonObject;
}

export interface AddedBlueprintNodes {
    readonly state: BlueprintState;
    readonly ids: readonly string[];
}

export function takenNodeIdsOf(state: BlueprintState): Set<string> {
    const functions = Array.isArray(state.functions) ? state.functions.filter(isSceneJsonObject) : [];
    return new Set([...nodesOf(state), ...functions.flatMap(nodesOf)].map(nodeIdOf));
}

export function withAddedNodes(state: BlueprintState, added: readonly NewBlueprintNode[]): AddedBlueprintNodes {
    const taken = takenNodeIdsOf(state);
    const ids: string[] = [];
    const nodes = added.map((node): SceneJsonObject => {
        const id = freshNodeId(node.type, taken);
        taken.add(id);
        ids.push(id);
        return {id, type: node.type, at: [...roundedPosition(node.at[0], node.at[1])], values: {...node.values}};
    });
    return {state: withNodes(state, [...nodesOf(state), ...nodes]), ids};
}

export function withoutNodes(state: BlueprintState, ids: ReadonlySet<string>): BlueprintState {
    const touches = (reference: string): boolean => ids.has(pinEndOf(reference).nodeId);
    const nodes = nodesOf(state).filter(node => !ids.has(nodeIdOf(node)));
    return withLinks(withNodes(state, nodes), linksOf(state).filter(([from, to]) => !touches(from) && !touches(to)));
}

export function withNodePositions(state: BlueprintState, positions: ReadonlyMap<string, BlueprintNodePosition>): BlueprintState {
    return withNodes(state, nodesOf(state).map(node => {
        const at = positions.get(nodeIdOf(node));
        return at === undefined ? node : {...node, at: [...roundedPosition(at[0], at[1])]};
    }));
}

export function withNodeValue(state: BlueprintState, nodeId: string, key: string, valueOrUndefinedToClear: SceneJsonValue | undefined): BlueprintState {
    return withNodes(state, nodesOf(state).map(node => {
        if (nodeIdOf(node) !== nodeId) return node;
        const values: SceneJsonObject = {...nodeValuesOf(node)};
        if (valueOrUndefinedToClear === undefined) delete values[key];
        else values[key] = valueOrUndefinedToClear;
        return {...node, values};
    }));
}
