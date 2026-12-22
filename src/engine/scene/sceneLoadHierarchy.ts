import type {Entity, World} from "../core";
import {Children} from "../translation/children";
import type {SceneDocument} from "./sceneDocument";
import {sceneEntitiesInCreationOrder} from "./sceneEntityRows";
import {orderedSceneRoots, parentEntityOf, setSceneRootOrder} from "./sceneHierarchy";

const UNORDERED_SIBLING = Number.POSITIVE_INFINITY;

export interface DocumentHierarchy {
    readonly childrenByParentIndex: ReadonlyMap<number, readonly number[]>;
    readonly rootIndices: readonly number[];
}

function siblingRank(document: SceneDocument, index: number): number {
    return document.entities[index].siblingIndex ?? UNORDERED_SIBLING;
}

export function bySiblingOrder(document: SceneDocument): (a: number, b: number) => number {
    return (a, b) => (siblingRank(document, a) - siblingRank(document, b)) || (a - b);
}

export function loadedHierarchy(world: World, document: SceneDocument, entities: readonly Entity[]): DocumentHierarchy {
    const indexByEntity = new Map<Entity, number>();
    entities.forEach((entity, index) => indexByEntity.set(entity, index));
    const childrenByParentIndex = new Map<number, number[]>();
    const rootIndices: number[] = [];
    entities.forEach((entity, index) => {
        const parent = parentEntityOf(world, entity);
        const parentIndex = parent === undefined ? undefined : indexByEntity.get(parent);
        if (parentIndex === undefined) {
            rootIndices.push(index);
            return;
        }
        let children = childrenByParentIndex.get(parentIndex);
        if (children === undefined) childrenByParentIndex.set(parentIndex, children = []);
        children.push(index);
    });
    const order = bySiblingOrder(document);
    for (const children of childrenByParentIndex.values()) children.sort(order);
    rootIndices.sort(order);
    return {childrenByParentIndex, rootIndices};
}

export function childrenComponentOf(world: World, parent: Entity): Children {
    const entityManager = world.entityManager;
    const existing = entityManager.getComponent<Children>(parent, Children);
    if (existing !== undefined) return existing;
    entityManager.addComponent(parent, new Children());
    return entityManager.getComponent<Children>(parent, Children)!;
}

export function orderChildren(world: World, hierarchy: DocumentHierarchy, entities: readonly Entity[]): void {
    for (const [parentIndex, childIndices] of hierarchy.childrenByParentIndex) {
        const children = childrenComponentOf(world, entities[parentIndex]);
        childIndices.forEach((childIndex, rank) => {
            if (children.indexOf(entities[childIndex]) !== rank) children.insertChild(entities[childIndex], rank);
        });
    }
}

function sceneRootsInCreationOrder(world: World): Entity[] {
    return sceneEntitiesInCreationOrder(world).filter(entity => parentEntityOf(world, entity) === undefined);
}

export function placeRoots(world: World, roots: readonly Entity[], index: number | undefined): void {
    const placed = new Set(roots);
    const others = orderedSceneRoots(world, sceneRootsInCreationOrder(world)).filter(root => !placed.has(root));
    const at = index === undefined ? others.length : Math.max(0, Math.min(index, others.length));
    setSceneRootOrder(world, [...others.slice(0, at), ...roots, ...others.slice(at)]);
}

export function rootsHaveSiblingIndex(document: SceneDocument, rootIndices: readonly number[]): boolean {
    return rootIndices.some(index => document.entities[index].siblingIndex !== undefined);
}
