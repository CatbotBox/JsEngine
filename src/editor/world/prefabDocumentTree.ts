import {isSceneJsonObject, PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY} from "../../engine/scene";
import type {SceneDocument, SceneEntityRecord} from "../../engine/scene";

export const ROOT_ENTITY_PATH = "";

const PATH_SEPARATOR = "/";
const FIELD_SEPARATOR = ".";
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

export function childEntityPath(parentPath: string, childIndex: number): string {
    return parentPath === ROOT_ENTITY_PATH ? `${childIndex}` : `${parentPath}${PATH_SEPARATOR}${childIndex}`;
}

export function componentOverridePath(entityPath: string, typeName: string): string {
    return `${entityPath}${PATH_SEPARATOR}${typeName}`;
}

export function fieldOverridePath(entityPath: string, typeName: string, key: string): string {
    return `${componentOverridePath(entityPath, typeName)}${FIELD_SEPARATOR}${key}`;
}

export function entityPropertyPath(entityPath: string, property: string): string {
    return `${entityPath}${PATH_SEPARATOR}${property}`;
}

export function entityPathsOf(document: SceneDocument, tree: DocumentTree = documentTree(document)): Map<number, string> {
    const paths = new Map<number, string>();
    const root = tree.roots[0];
    if (root === undefined) return paths;
    const visit = (index: number, path: string) => {
        if (paths.has(index)) return;
        paths.set(index, path);
        tree.childrenOf(index).forEach((child, childIndex) => visit(child, childEntityPath(path, childIndex)));
    };
    visit(root, ROOT_ENTITY_PATH);
    return paths;
}

export function subtreeRecordIndices(document: SceneDocument, rootIndex: number): number[] {
    const tree = documentTree(document);
    const included = new Set<number>();
    const visit = (index: number) => {
        if (included.has(index)) return;
        included.add(index);
        for (const child of tree.childrenOf(index)) visit(child);
    };
    visit(rootIndex);
    return [...included].sort((a, b) => a - b);
}

export function subtreeDocument(document: SceneDocument, rootIndex: number): SceneDocument {
    const included = subtreeRecordIndices(document, rootIndex);
    const entities = included.map(index => {
        const record = document.entities[index];
        if (index !== rootIndex) return record;
        const components = {...record.components};
        delete components[PARENT_COMPONENT_NAME];
        return {id: record.id, name: record.name, enabled: record.enabled, components};
    });
    return {format: document.format, version: document.version, entities};
}
