import type {Entity} from "../../engine/core";
import type {EditorRecordId, EditorRecordRef} from "../editorProtocol";

export interface RecordedEntities {
    readonly entities: readonly Entity[];
    readonly records?: readonly (EditorRecordRef | null)[];
}

const RECORD_KEY_SEPARATOR = "/";

function recordKeyOf(entities: RecordedEntities, index: number): string | undefined {
    const record = entities.records?.[index];
    return record === null || record === undefined ? undefined : `${record.sceneId}${RECORD_KEY_SEPARATOR}${record.recordId}`;
}

export function recordIdsOfRecords(records: readonly (EditorRecordRef | null)[]): EditorRecordId[] {
    return records.map(record => record === null ? null : record.recordId);
}

export function entityRemapOf(before: RecordedEntities, after: RecordedEntities): Map<Entity, Entity> {
    const remap = new Map<Entity, Entity>();
    const afterIndexByKey = new Map<string, number>();
    after.entities.forEach((_, index) => {
        const key = recordKeyOf(after, index);
        if (key !== undefined && !afterIndexByKey.has(key)) afterIndexByKey.set(key, index);
    });
    const claimed = new Set<number>();
    const unpairedBefore: Entity[] = [];
    before.entities.forEach((entity, index) => {
        const key = recordKeyOf(before, index);
        const afterIndex = key === undefined ? undefined : afterIndexByKey.get(key);
        if (afterIndex === undefined || claimed.has(afterIndex)) {
            unpairedBefore.push(entity);
            return;
        }
        claimed.add(afterIndex);
        remap.set(entity, after.entities[afterIndex]);
    });
    const unpairedAfter = after.entities.filter((_, index) => !claimed.has(index));
    const count = Math.min(unpairedBefore.length, unpairedAfter.length);
    for (let index = 0; index < count; index++) remap.set(unpairedBefore[index], unpairedAfter[index]);
    return remap;
}
