import {PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY} from "../../engine/scene";
import type {SceneDocument, SceneEntityRecord} from "../../engine/scene";
import {usageError} from "../cliArguments";
import {closeMatchHint} from "./closeMatchHint";

export interface SceneEntityNode {
    readonly entity: SceneEntityRecord;
    readonly children: readonly SceneEntityNode[];
}

const ENTITY_ID = /^\d+$/;
const UNORDERED_SIBLING = Number.POSITIVE_INFINITY;
const ID_SEPARATOR = ", ";

export function parentIdOf(entity: SceneEntityRecord): number | undefined {
    const parent = entity.components[PARENT_COMPONENT_NAME]?.[PARENT_ENTITY_KEY];
    return typeof parent === "number" ? parent : undefined;
}

function siblingRank(entity: SceneEntityRecord): number {
    return entity.siblingIndex ?? UNORDERED_SIBLING;
}

export function sceneEntityForest(document: SceneDocument): SceneEntityNode[] {
    const ids = new Set(document.entities.map(entity => entity.id));
    const childrenByParent = new Map<number | undefined, SceneEntityRecord[]>();
    for (const entity of document.entities) {
        const parentId = parentIdOf(entity);
        const key = parentId !== undefined && ids.has(parentId) ? parentId : undefined;
        let siblings = childrenByParent.get(key);
        if (siblings === undefined) childrenByParent.set(key, siblings = []);
        siblings.push(entity);
    }
    const documentOrder = new Map(document.entities.map((entity, index) => [entity, index]));
    const bySiblingOrder = (a: SceneEntityRecord, b: SceneEntityRecord) => (siblingRank(a) - siblingRank(b)) || (documentOrder.get(a)! - documentOrder.get(b)!);
    const nodesUnder = (parentId: number | undefined): SceneEntityNode[] => [...childrenByParent.get(parentId) ?? []]
        .sort(bySiblingOrder)
        .map(entity => ({entity, children: nodesUnder(entity.id)}));
    return nodesUnder(undefined);
}

function entityNames(document: SceneDocument): string[] {
    return document.entities.flatMap(entity => entity.name === null ? [] : [entity.name]);
}

export function sceneEntityNamed(document: SceneDocument, nameOrId: string, documentLabel: string): SceneEntityRecord {
    if (ENTITY_ID.test(nameOrId)) {
        const id = Number(nameOrId);
        const byId = document.entities.find(entity => entity.id === id);
        if (byId !== undefined) return byId;
    }
    const named = document.entities.filter(entity => entity.name === nameOrId);
    if (named.length === 1) return named[0];
    if (named.length > 1) throw usageError(`${documentLabel} has ${named.length} entities named "${nameOrId}" (ids ${named.map(entity => entity.id).join(ID_SEPARATOR)}); give an id instead`);
    throw usageError(`${documentLabel} has no entity named or numbered "${nameOrId}"${closeMatchHint(nameOrId, entityNames(document))}`);
}
