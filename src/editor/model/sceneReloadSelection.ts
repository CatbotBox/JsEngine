import type {Entity} from "../../engine/core";
import type {EditorEntitySummary, ListEntitiesResult} from "../editorProtocol";

const KEY_SEPARATOR = "/";
const GROUP_SEPARATOR = ":";
const ORDINAL_SEPARATOR = "#";
const RECORD_ID_MARKER = "@";
const UNNAMED = "";
const ROOT_PARENT = "";

type SceneNames = ReadonlyMap<number, string>;

function sceneNamesOf(listing: ListEntitiesResult): SceneNames {
    return new Map(listing.scenes.map(scene => [scene.id, scene.path ?? String(scene.id)]));
}

function sceneNameOf(sceneNames: SceneNames, sceneId: number): string {
    return sceneNames.get(sceneId) ?? String(sceneId);
}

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
    const sceneNames = sceneNamesOf(listing);
    const ordinals = ordinalsAmongSameNamedSiblings(listing.entities);
    const keys = new Map<Entity, string>();
    const keyOf = (summary: EditorEntitySummary): string => {
        const known = keys.get(summary.entity);
        if (known !== undefined) return known;
        const parent = summary.parent === null ? undefined : byEntity.get(summary.parent);
        const prefix = parent === undefined ? sceneNameOf(sceneNames, summary.sceneId) : keyOf(parent);
        const key = prefix + KEY_SEPARATOR + (summary.name ?? UNNAMED) + ORDINAL_SEPARATOR + ordinals.get(summary.entity);
        keys.set(summary.entity, key);
        return key;
    };
    for (const summary of listing.entities) keyOf(summary);
    return keys;
}

interface RecordKeys {
    readonly byEntity: ReadonlyMap<Entity, string>;
    readonly scenesWithRecords: ReadonlySet<string>;
}

function recordKeysOf(listing: ListEntitiesResult): RecordKeys {
    const sceneNames = sceneNamesOf(listing);
    const byEntity = new Map<Entity, string>();
    const scenesWithRecords = new Set<string>();
    for (const summary of listing.entities) {
        if (summary.recordId === null) continue;
        const sceneName = sceneNameOf(sceneNames, summary.sceneId);
        scenesWithRecords.add(sceneName);
        byEntity.set(summary.entity, sceneName + KEY_SEPARATOR + RECORD_ID_MARKER + summary.recordId);
    }
    return {byEntity, scenesWithRecords};
}

function entitiesByKey(keys: ReadonlyMap<Entity, string>): Map<string, Entity> {
    return new Map([...keys].map(([entity, key]) => [key, entity]));
}

export function selectionAfterReload(before: ListEntitiesResult, after: ListEntitiesResult, selection: readonly Entity[]): Entity[] {
    const sceneNamesBefore = sceneNamesOf(before);
    const sceneOfBefore = new Map(before.entities.map(summary => [summary.entity, sceneNameOf(sceneNamesBefore, summary.sceneId)]));
    const recordsBefore = recordKeysOf(before);
    const recordsAfter = recordKeysOf(after);
    const pathKeysBefore = entityPathKeys(before);
    const byRecordKeyAfter = entitiesByKey(recordsAfter.byEntity);
    const byPathKeyAfter = entitiesByKey(entityPathKeys(after));
    const kept: Entity[] = [];
    for (const entity of selection) {
        const recordKey = recordsBefore.byEntity.get(entity);
        const sceneName = sceneOfBefore.get(entity);
        const matchedByRecord = recordKey !== undefined && sceneName !== undefined && recordsAfter.scenesWithRecords.has(sceneName);
        const pathKey = pathKeysBefore.get(entity);
        const match = matchedByRecord ? byRecordKeyAfter.get(recordKey) : pathKey === undefined ? undefined : byPathKeyAfter.get(pathKey);
        if (match !== undefined) kept.push(match);
    }
    return kept;
}
