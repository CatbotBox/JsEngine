import type {SceneDocument, SceneEntityRecord} from "../../engine/scene";
import {sceneEntityForest} from "./sceneEntities";
import type {SceneEntityNode} from "./sceneEntities";

export type ParentKey = number | undefined;

export type SiblingGroups = Map<ParentKey, number[]>;

const ROOTS: ParentKey = undefined;

function collectGroups(parent: ParentKey, nodes: readonly SceneEntityNode[], groups: SiblingGroups): void {
    groups.set(parent, nodes.map(node => node.entity.id));
    for (const node of nodes) collectGroups(node.entity.id, node.children, groups);
}

export function siblingGroupsOf(document: SceneDocument): SiblingGroups {
    const groups: SiblingGroups = new Map();
    collectGroups(ROOTS, sceneEntityForest(document), groups);
    return groups;
}

function withoutSiblingIndex(record: SceneEntityRecord): SceneEntityRecord {
    const {id, name, enabled, components} = record;
    return {id, name, enabled, components};
}

function withSiblingIndex(record: SceneEntityRecord, siblingIndex: number): SceneEntityRecord {
    const {id, name, enabled, components} = record;
    return {id, name, enabled, siblingIndex, components};
}

export function withSiblingOrder(document: SceneDocument, groups: SiblingGroups): SceneDocument {
    const documentIndex = new Map(document.entities.map((record, index) => [record.id, index]));
    const siblingIndexById = new Map<number, number>();
    for (const group of groups.values()) {
        const inDocumentOrder = [...group].sort((a, b) => documentIndex.get(a)! - documentIndex.get(b)!);
        if (inDocumentOrder.every((id, index) => id === group[index])) continue;
        group.forEach((id, index) => siblingIndexById.set(id, index));
    }
    const entities = document.entities.map(record => {
        const siblingIndex = siblingIndexById.get(record.id);
        return siblingIndex === undefined ? withoutSiblingIndex(record) : withSiblingIndex(record, siblingIndex);
    });
    return {...document, entities};
}

export function placedInGroup(group: readonly number[], id: number, indexOrEnd: number | undefined): number[] {
    const others = group.filter(member => member !== id);
    const at = indexOrEnd === undefined ? others.length : Math.min(indexOrEnd, others.length);
    return [...others.slice(0, at), id, ...others.slice(at)];
}

export function subtreeIdsOf(document: SceneDocument, rootId: number): Set<number> {
    const groups = siblingGroupsOf(document);
    const ids = new Set<number>([rootId]);
    const queue = [rootId];
    for (let index = 0; index < queue.length; index++) {
        for (const child of groups.get(queue[index]) ?? []) {
            if (ids.has(child)) continue;
            ids.add(child);
            queue.push(child);
        }
    }
    return ids;
}
