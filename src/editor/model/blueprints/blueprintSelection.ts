import type {BlueprintLink} from "../../../engine/blueprints/blueprintDocument";
import {linksOf, nodeIdsOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {sameLink} from "./blueprintLinkEdits";

export interface BlueprintSelection {
    readonly nodes: readonly string[];
    readonly link: BlueprintLink | undefined;
}

export const NO_BLUEPRINT_SELECTION: BlueprintSelection = {nodes: [], link: undefined};

export function nodeSelection(ids: readonly string[]): BlueprintSelection {
    return {nodes: [...new Set(ids)], link: undefined};
}

export function linkSelection(link: BlueprintLink): BlueprintSelection {
    return {nodes: [], link};
}

export function isNodeSelected(selection: BlueprintSelection, id: string): boolean {
    return selection.nodes.includes(id);
}

export function isLinkSelected(selection: BlueprintSelection, link: BlueprintLink): boolean {
    return selection.link !== undefined && sameLink(selection.link, link);
}

export function toggledNode(selection: BlueprintSelection, id: string): BlueprintSelection {
    return nodeSelection(isNodeSelected(selection, id) ? selection.nodes.filter(each => each !== id) : [...selection.nodes, id]);
}

export function withNodesAdded(selection: BlueprintSelection, ids: readonly string[]): BlueprintSelection {
    return nodeSelection([...selection.nodes, ...ids]);
}

export function prunedSelection(selection: BlueprintSelection, state: BlueprintState): BlueprintSelection {
    const ids = nodeIdsOf(state);
    const nodes = selection.nodes.filter(id => ids.has(id));
    const link = selection.link;
    const linkKept = link === undefined || linksOf(state).some(existing => sameLink(existing, link));
    if (nodes.length === selection.nodes.length && linkKept) return selection;
    return {nodes, link: linkKept ? link : undefined};
}
