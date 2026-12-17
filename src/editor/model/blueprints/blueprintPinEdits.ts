import type {BlueprintLink} from "../../../engine/blueprints/blueprintDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import {linksOf, nodeIdOf, nodesOf, nodeValuesOf, pinEndOf, pinReference, withLinks, withNodes} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {functionsOf, mapGraphs} from "./blueprintShownGraph";

export interface BlueprintPinRename {
    readonly nodeIds: ReadonlySet<string>;
    readonly from: string;
    readonly to: string;
}

const KEEPS_NO_VALUE = (): boolean => false;

export function allNodesOf(state: BlueprintState): readonly SceneJsonObject[] {
    return [...nodesOf(state), ...functionsOf(state).flatMap(nodesOf)];
}

export function withNodesChanged(state: BlueprintState, change: (node: SceneJsonObject) => SceneJsonObject): BlueprintState {
    return mapGraphs(state, graph => graph.nodes === undefined ? graph : withNodes(graph, nodesOf(graph).map(change)));
}

function withLinksChanged(state: BlueprintState, change: (links: readonly BlueprintLink[]) => readonly BlueprintLink[]): BlueprintState {
    return mapGraphs(state, graph => graph.links === undefined ? graph : withLinks(graph, change(linksOf(graph))));
}

function holds(nodeIds: ReadonlySet<string>, reference: string, pin: string): boolean {
    const end = pinEndOf(reference);
    return end.pin === pin && nodeIds.has(end.nodeId);
}

function renamedReference(reference: string, rename: BlueprintPinRename): string {
    return holds(rename.nodeIds, reference, rename.from) ? pinReference({nodeId: pinEndOf(reference).nodeId, pin: rename.to}) : reference;
}

function withValues(node: SceneJsonObject, entries: readonly (readonly [string, SceneJsonValue])[]): SceneJsonObject {
    return {...node, values: Object.fromEntries(entries)};
}

export function withRenamedPin(state: BlueprintState, rename: BlueprintPinRename): BlueprintState {
    if (rename.from === rename.to) return state;
    const linked = withLinksChanged(state, links => links.map(([from, to]) => [renamedReference(from, rename), renamedReference(to, rename)]));
    return withNodesChanged(linked, node => {
        const values = nodeValuesOf(node);
        if (!rename.nodeIds.has(nodeIdOf(node)) || !(rename.from in values)) return node;
        return withValues(node, Object.entries(values).map(([key, value]) => [key === rename.from ? rename.to : key, value]));
    });
}

export function withPinValuesKept(state: BlueprintState, nodeIds: ReadonlySet<string>, pin: string, keeps: (value: SceneJsonValue) => boolean): BlueprintState {
    return withNodesChanged(state, node => {
        const values = nodeValuesOf(node), value = values[pin];
        if (!nodeIds.has(nodeIdOf(node)) || value === undefined || keeps(value)) return node;
        return withValues(node, Object.entries(values).filter(([key]) => key !== pin));
    });
}

export function withoutPin(state: BlueprintState, nodeIds: ReadonlySet<string>, pin: string): BlueprintState {
    const unlinked = withLinksChanged(state, links => links.filter(([from, to]) => !holds(nodeIds, from, pin) && !holds(nodeIds, to, pin)));
    return withPinValuesKept(unlinked, nodeIds, pin, KEEPS_NO_VALUE);
}
