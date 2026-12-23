import {isSceneJsonObject, PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY} from "../../engine/scene";
import type {SceneDocument, SceneEntityRecord} from "../../engine/scene";
import {ROOT_ENTITY_PATH} from "../model/prefabInstancePaths";

const UNORDERED_SIBLING = Number.POSITIVE_INFINITY;

export interface DocumentTree {
    readonly roots: readonly number[];
    readonly indexById: ReadonlyMap<number, number>;

    childrenOf(index: number): readonly number[];
}

const NO_CHILDREN: readonly number[] = [];

export function parentIdOf(record: SceneEntityRecord): number | undefined {
    const link = record.components[PARENT_COMPONENT_NAME];
    if (!isSceneJsonObject(link)) return undefined;
    const id = link[PARENT_ENTITY_KEY];
    return typeof id === "number" ? id : undefined;
}

export function documentTree(document: SceneDocument): DocumentTree {
    const indexById = new Map<number, number>();
    document.entities.forEach((record, index) => indexById.set(record.id, index));
    const children = new Map<number, number[]>();
    const roots: number[] = [];
    document.entities.forEach((record, index) => {
        const parentId = parentIdOf(record);
        const parentIndex = parentId === undefined ? undefined : indexById.get(parentId);
        if (parentIndex === undefined || parentIndex === index) {
            roots.push(index);
            return;
        }
        let siblings = children.get(parentIndex);
        if (siblings === undefined) children.set(parentIndex, siblings = []);
        siblings.push(index);
    });
    const rank = (index: number) => document.entities[index].siblingIndex ?? UNORDERED_SIBLING;
    const bySiblingOrder = (a: number, b: number) => (rank(a) - rank(b)) || (a - b);
    for (const siblings of children.values()) siblings.sort(bySiblingOrder);
    roots.sort(bySiblingOrder);
    return {roots, indexById, childrenOf: index => children.get(index) ?? NO_CHILDREN};
}

export function indicesParentsFirst(tree: DocumentTree): number[] {
    const ordered = new Set<number>();
    const visit = (index: number): void => {
        if (ordered.has(index)) return;
        ordered.add(index);
        for (const child of tree.childrenOf(index)) visit(child);
    };
    if (tree.roots.length > 0) visit(tree.roots[0]);
    return [...ordered];
}

export function prefabEntityPath(document: SceneDocument, tree: DocumentTree, index: number): string {
    return index === tree.roots[0] ? ROOT_ENTITY_PATH : `${document.entities[index].id}`;
}

export function withoutParent(record: SceneEntityRecord): SceneEntityRecord {
    const components = {...record.components};
    delete components[PARENT_COMPONENT_NAME];
    return {id: record.id, name: record.name, enabled: record.enabled, components};
}
