import type {Entity, World} from "../../engine/core";
import {NULL_ENTITY} from "../../engine/core/entity";
import {ComponentType} from "../../engine/core/componentType";
import {InterpolatedTransform} from "../../engine/translation/interpolatedTransform";
import {serializeWorld} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneDocument, SceneSnapshot} from "../../engine/scene";
import type {EditorMode, EditorRecordId, WorldSnapshot} from "../editorProtocol";
import {inCoopSession} from "./reloadedCoopSession";
import type {SceneRecordIds} from "./sceneRecordIds";

export const MISSING_SNAPSHOT_RECORD = -1;

export interface EditorWorldSnapshot extends SceneSnapshot {
    readonly recordIds: readonly EditorRecordId[];
}

export interface EditorSessionState {
    readonly mode: EditorMode;
    readonly gameplayTicks: number;
    readonly editSnapshot: EditorWorldSnapshot | undefined;
}

export function editorWorldSnapshot(world: World, registry: ComponentSchemaRegistry, recordIds: SceneRecordIds): EditorWorldSnapshot {
    const saved = serializeWorld(world, registry);
    return {document: saved.document, entities: saved.entities, recordIds: recordIds.recordIdsOf(saved.entities)};
}

export function exportWorldSnapshot(world: World, registry: ComponentSchemaRegistry, recordIds: SceneRecordIds, state: EditorSessionState): WorldSnapshot {
    const saved = serializeWorld(world, registry);
    const exported = {
        documentText: JSON.stringify(saved.document),
        mode: state.mode,
        gameplayTicks: state.gameplayTicks,
        inCoopSession: inCoopSession(world),
        entities: saved.entities,
        records: recordIds.recordRefsOf(saved.entities),
        nextRecordIds: recordIds.nextRecordIds(),
    };
    if (state.mode === "edit" || state.editSnapshot === undefined) return exported;
    const recordByEntity = new Map<Entity, number>();
    saved.entities.forEach((entity, index) => recordByEntity.set(entity, index));
    return {
        ...exported,
        editSnapshotText: JSON.stringify(state.editSnapshot.document),
        editSnapshotRecords: state.editSnapshot.entities.map(entity => recordByEntity.get(entity) ?? MISSING_SNAPSHOT_RECORD),
        editSnapshotRecordIds: state.editSnapshot.recordIds,
    };
}

export function snapInterpolatedTransforms(world: World): void {
    const interpolatedType = ComponentType.of(InterpolatedTransform);
    for (const archetype of world.archetypes.values()) {
        const column = archetype.getColumn(interpolatedType);
        if (column === undefined) continue;
        const count = archetype.entityCountIncludingDisabled;
        for (let row = 0; row < count; row++) (column.get(row) as InterpolatedTransform).snap();
    }
}

export function requireOneRecordIdPerRecord(recordIds: readonly EditorRecordId[] | undefined, document: SceneDocument, listName: string): void {
    if (recordIds !== undefined && recordIds.length !== document.entities.length) {
        throw new Error(`${listName} lists ${recordIds.length} record ids for ${document.entities.length} document entities`);
    }
}

export function importedEditSnapshot(
    document: SceneDocument,
    records: readonly number[] | undefined,
    loaded: readonly Entity[],
    recordIds: readonly EditorRecordId[] | undefined,
): EditorWorldSnapshot {
    if (records !== undefined && records.length !== document.entities.length) {
        throw new Error(`importSnapshot: editSnapshotRecords lists ${records.length} records for ${document.entities.length} edit snapshot entities`);
    }
    requireOneRecordIdPerRecord(recordIds, document, "importSnapshot: editSnapshotRecordIds");
    const used = new Set<number>();
    const entities = document.entities.map((_, index) => {
        const record = records?.[index] ?? MISSING_SNAPSHOT_RECORD;
        if (record < 0 || record >= loaded.length || used.has(record)) return NULL_ENTITY;
        used.add(record);
        return loaded[record];
    });
    return {document, entities, recordIds: recordIds ?? document.entities.map(() => null)};
}
