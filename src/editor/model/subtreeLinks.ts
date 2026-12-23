import type {Entity} from "../../engine/core";
import type {EditorEntityDetails, EditorEntityLinks, EditorFieldEdit} from "../editorProtocol";
import {EditorRequestError} from "./editorClient";
import {entityRefsIn, HOLDS_NO_ENTITIES, jsonOfStoredValue, jsonOfStoredValues, storedValueOf, storedValuesOf} from "./undoStack";
import type {EntityRef, EntityRefs, EntityValueShapes, HandleOrNullOf, StoredValue, StoredValues, UndoContext} from "./undoStack";

interface StoredLinkedComponent {
    readonly ref: EntityRef;
    readonly typeName: string;
    readonly values: StoredValues;
    readonly linkingKeys: readonly string[];
    readonly lostWithoutLinks: boolean;
}

interface StoredLinkedResource {
    readonly typeName: string;
    readonly key: string;
    readonly value: StoredValue;
}

export interface SubtreeLinks {
    readonly components: readonly StoredLinkedComponent[];
    readonly resources: readonly StoredLinkedResource[];
}

export const NO_LINKS: SubtreeLinks = {components: [], resources: []};

export interface LinkShapes {
    entityValueShapes(typeName: string): EntityValueShapes;

    resourceValueShapes(typeName: string): EntityValueShapes;
}

export function storedLinksOf(refs: EntityRefs, links: EditorEntityLinks, shapes: LinkShapes): SubtreeLinks {
    return {
        components: links.components.map(({entity, typeName, values, linkingKeys, lostWithoutLinks}) => ({
            ref: refs.refOf(entity),
            typeName,
            values: storedValuesOf(refs, values, shapes.entityValueShapes(typeName)),
            linkingKeys,
            lostWithoutLinks,
        })),
        resources: links.resources.map(({typeName, key, value}) => ({
            typeName,
            key,
            value: storedValueOf(refs, value, shapes.resourceValueShapes(typeName).get(key) ?? HOLDS_NO_ENTITIES),
        })),
    };
}

export interface DroppedLink {
    readonly typeName: string;
    readonly key: string;
    readonly dropsComponent: boolean;
}

export const livingHandleOf: HandleOrNullOf = ref => ref.alive ? ref.handle : null;

export function linksOwnedBy(links: SubtreeLinks, owners: ReadonlySet<EntityRef>): SubtreeLinks {
    return {components: links.components.filter(link => owners.has(link.ref)), resources: []};
}

export function droppedLinks(links: SubtreeLinks, handleOrNullOf: HandleOrNullOf): DroppedLink[] {
    return links.components.flatMap(({typeName, values, linkingKeys, lostWithoutLinks}) => {
        const missing = linkingKeys.filter(key => entityRefsIn(values.get(key)!).some(ref => handleOrNullOf(ref) === null));
        const json = jsonOfStoredValues(values, handleOrNullOf);
        const dropsComponent = lostWithoutLinks && missing.some(key => json[key] === null);
        return missing.map(key => ({typeName, key, dropsComponent}));
    });
}

async function answerOrUndefined<T>(answer: Promise<T>): Promise<T | undefined> {
    try {
        return await answer;
    } catch (error) {
        if (error instanceof EditorRequestError) return undefined;
        throw error;
    }
}

function sameJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

function detailsOf(context: UndoContext, entity: Entity): Promise<EditorEntityDetails | undefined> {
    return answerOrUndefined(context.client.request({op: "getEntity", entity}));
}

export async function linksLeftByRemoval(context: UndoContext, links: SubtreeLinks, removed: ReadonlySet<EntityRef>): Promise<SubtreeLinks> {
    const remaining: HandleOrNullOf = ref => removed.has(ref) || !ref.alive ? null : ref.handle;

    const isLeft = async (link: StoredLinkedComponent): Promise<boolean> => {
        if (removed.has(link.ref)) return true;
        const details = link.ref.alive ? await detailsOf(context, link.ref.handle) : undefined;
        if (details === undefined) return false;
        const component = details.components.find(candidate => candidate.typeName === link.typeName);
        if (component === undefined) return link.lostWithoutLinks;
        return link.linkingKeys.every(key => sameJson(component.fields[key], jsonOfStoredValue(link.values.get(key)!, remaining)));
    };

    const components: StoredLinkedComponent[] = [];
    for (const link of links.components) if (await isLeft(link)) components.push(link);
    const resources: StoredLinkedResource[] = [];
    for (const link of links.resources) {
        const details = await answerOrUndefined(context.client.request({op: "getResource", typeName: link.typeName}));
        if (details !== undefined && sameJson(details.fields[link.key], jsonOfStoredValue(link.value, remaining))) resources.push(link);
    }
    return {components, resources};
}

export async function restoreLinks(context: UndoContext, links: SubtreeLinks, handleOrNullOf: HandleOrNullOf = livingHandleOf): Promise<void> {
    const edits: EditorFieldEdit[] = [];
    for (const {ref, typeName, values, linkingKeys, lostWithoutLinks} of links.components) {
        const entity = handleOrNullOf(ref);
        if (entity === null) continue;
        const json = jsonOfStoredValues(values, handleOrNullOf);
        if (lostWithoutLinks) {
            if (linkingKeys.some(key => json[key] === null)) continue;
            const details = await detailsOf(context, entity);
            if (details?.components.some(component => component.typeName === typeName) !== true) {
                await context.client.request({op: "addComponent", entity, typeName, values: json});
                continue;
            }
        }
        for (const key of linkingKeys) edits.push({entity, typeName, key, value: json[key]});
    }
    if (edits.length > 0) await context.client.request({op: "setFields", edits});
    for (const {typeName, key, value} of links.resources) {
        await context.client.request({op: "setResourceField", typeName, key, value: jsonOfStoredValue(value, handleOrNullOf)});
    }
}
