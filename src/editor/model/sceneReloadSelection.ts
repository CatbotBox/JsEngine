import type {Entity} from "../../engine/core";
import type {EditorEntitySummary, ListEntitiesResult} from "../editorProtocol";

const KEY_SEPARATOR = "/";
const GROUP_SEPARATOR = ":";
const ORDINAL_SEPARATOR = "#";
const UNNAMED = "";
const ROOT_PARENT = "";

function siblingGroupOf(summary: EditorEntitySummary): string {
    return [summary.sceneId, summary.parent ?? ROOT_PARENT, summary.name ?? UNNAMED].join(GROUP_SEPARATOR);
}

function ordinalsAmongSameNamedSiblings(entities: readonly EditorEntitySummary[]): Map<Entity, number> {
    const groups = new Map<string, EditorEntitySummary[]>();
    for (const summary of entities) {
        const key = siblingGroupOf(summary);
        let group = groups.get(key);
        if (group === undefined) groups.set(key, group = []);
        group.push(summary);
    }
    const ordinals = new Map<Entity, number>();
    for (const group of groups.values()) {
        group.sort((a, b) => a.siblingIndex - b.siblingIndex);
        group.forEach((summary, ordinal) => ordinals.set(summary.entity, ordinal));
    }
    return ordinals;
}

export function entityPathKeys(listing: ListEntitiesResult): Map<Entity, string> {
    const byEntity = new Map(listing.entities.map(summary => [summary.entity, summary]));
    const sceneNames = new Map(listing.scenes.map(scene => [scene.id, scene.path ?? String(scene.id)]));
    const ordinals = ordinalsAmongSameNamedSiblings(listing.entities);
    const keys = new Map<Entity, string>();
    const keyOf = (summary: EditorEntitySummary): string => {
        const known = keys.get(summary.entity);
        if (known !== undefined) return known;
        const parent = summary.parent === null ? undefined : byEntity.get(summary.parent);
        const prefix = parent === undefined ? sceneNames.get(summary.sceneId) ?? String(summary.sceneId) : keyOf(parent);
        const key = prefix + KEY_SEPARATOR + (summary.name ?? UNNAMED) + ORDINAL_SEPARATOR + ordinals.get(summary.entity);
        keys.set(summary.entity, key);
        return key;
    };
    for (const summary of listing.entities) keyOf(summary);
    return keys;
}

export function selectionAfterReload(before: ListEntitiesResult, after: ListEntitiesResult, selection: readonly Entity[]): Entity[] {
    const keysBefore = entityPathKeys(before);
    const entitiesAfter = new Map([...entityPathKeys(after)].map(([entity, key]) => [key, entity]));
    const kept: Entity[] = [];
    for (const entity of selection) {
        const key = keysBefore.get(entity);
        const match = key === undefined ? undefined : entitiesAfter.get(key);
        if (match !== undefined) kept.push(match);
    }
    return kept;
}
