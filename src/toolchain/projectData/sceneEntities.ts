import {PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY} from "../../engine/scene";
import type {SceneDocument, SceneEntityRecord} from "../../engine/scene";
import {usageError} from "../cliArguments";
import {limitedNames} from "../output/textLimits";
import {validNamesHint} from "./closeMatchHint";
import type {EntityNode} from "./entityForest";

export type SceneEntityNode = EntityNode<SceneEntityRecord>;

const ENTITY_ID = /^\d+$/;
const UNORDERED_SIBLING = Number.POSITIVE_INFINITY;
const MAX_IDS_LISTED = 12;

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

export interface AddressedEntities<T> {
    readonly entities: readonly T[];
    readonly idOf: (entity: T) => number;
    readonly nameOf: (entity: T) => string | null;
    readonly listingCommand: string;
}

export function entityNamedIn<T>(addressed: AddressedEntities<T>, nameOrId: string, containerLabel: string): T {
    const {entities, idOf, nameOf, listingCommand} = addressed;
    if (ENTITY_ID.test(nameOrId)) {
        const id = Number(nameOrId);
        const byId = entities.find(entity => idOf(entity) === id);
        if (byId !== undefined) return byId;
    }
    const named = entities.filter(entity => nameOf(entity) === nameOrId);
    if (named.length === 1) return named[0];
    if (named.length > 1) throw usageError(`${containerLabel} has ${named.length} entities named "${nameOrId}" (ids ${limitedNames(named.map(entity => String(idOf(entity))), MAX_IDS_LISTED)}); give an id instead`);
    const names = entities.flatMap(entity => nameOf(entity) ?? []);
    throw usageError(`${containerLabel} has no entity named or numbered "${nameOrId}"${validNamesHint(nameOrId, names, listingCommand)}`);
}

export function sceneEntityNamed(document: SceneDocument, nameOrId: string, documentLabel: string): SceneEntityRecord {
    return entityNamedIn({entities: document.entities, idOf: entity => entity.id, nameOf: entity => entity.name, listingCommand: `jsengine inspect scene ${documentLabel}`}, nameOrId, documentLabel);
}
