import type {Entity, World} from "../../engine/core";
import {FIRST_SCENE_ENTITY_ID} from "../../engine/scene";
import type {SceneDocument, SceneSaveOptions} from "../../engine/scene";
import type {EditorRecordId, EditorRecordRef} from "../editorProtocol";
import {entitiesInCreationOrder} from "./entityInspection";
import type {SceneMembership} from "./sceneMembership";

interface HeldRecordId {
    readonly sceneId: number;
    readonly recordId: number;
}

const HIGHEST_OF_NO_RECORD_IDS = FIRST_SCENE_ENTITY_ID - 1;

function highestOf(ids: Iterable<number>): number {
    let highest = HIGHEST_OF_NO_RECORD_IDS;
    for (const id of ids) highest = Math.max(highest, id);
    return highest;
}

export function uniqueRecordIds(heldIds: readonly (EditorRecordId | undefined)[]): number[] {
    const taken = new Set<number>();
    const kept = heldIds.map(id => {
        if (id === null || id === undefined || taken.has(id)) return undefined;
        taken.add(id);
        return id;
    });
    let highest = highestOf(taken);
    return kept.map(id => id ?? ++highest);
}

export function documentRecordIds(document: SceneDocument): number[] {
    return document.entities.map(record => record.id);
}

export class SceneRecordIds {
    public readonly saveOptions: SceneSaveOptions = {recordIdsOf: entities => uniqueRecordIds(this.recordIdsOf(entities))};
    private readonly held = new Map<Entity, HeldRecordId>();

    public constructor(private readonly world: World, private readonly membership: SceneMembership) {
    }

    public clear(): void {
        this.held.clear();
    }

    public adopt(entities: readonly Entity[], recordIds: readonly EditorRecordId[]): void {
        if (recordIds.length !== entities.length) throw new Error(`${recordIds.length} record ids were given for ${entities.length} entities`);
        const sceneOf = this.membership.sceneLookup();
        entities.forEach((entity, index) => {
            const recordId = recordIds[index];
            if (recordId === null) this.held.delete(entity);
            else this.held.set(entity, {sceneId: sceneOf(entity), recordId});
        });
    }

    public assignMissing(): void {
        const entities = entitiesInCreationOrder(this.world);
        this.forgetAllBut(new Set(entities));
        const sceneOf = this.membership.sceneLookup();
        const usedByScene = new Map<number, Set<number>>();
        const usedIn = (sceneId: number): Set<number> => {
            let used = usedByScene.get(sceneId);
            if (used === undefined) usedByScene.set(sceneId, used = new Set());
            return used;
        };
        const unsettled: Entity[] = [];
        for (const entity of entities) {
            const held = this.held.get(entity);
            const sceneId = sceneOf(entity);
            const used = usedIn(sceneId);
            if (held !== undefined && held.sceneId === sceneId && !used.has(held.recordId)) used.add(held.recordId);
            else unsettled.push(entity);
        }
        const unnumbered: Entity[] = [];
        for (const entity of unsettled) {
            const held = this.held.get(entity);
            const sceneId = sceneOf(entity);
            const used = usedIn(sceneId);
            if (held === undefined || used.has(held.recordId)) {
                unnumbered.push(entity);
                continue;
            }
            used.add(held.recordId);
            this.held.set(entity, {sceneId, recordId: held.recordId});
        }
        const highestByScene = new Map<number, number>();
        for (const entity of unnumbered) {
            const sceneId = sceneOf(entity);
            const recordId = (highestByScene.get(sceneId) ?? highestOf(usedIn(sceneId))) + 1;
            highestByScene.set(sceneId, recordId);
            this.held.set(entity, {sceneId, recordId});
        }
    }

    public recordIdOf(entity: Entity): EditorRecordId {
        return this.held.get(entity)?.recordId ?? null;
    }

    public recordIdsOf(entities: readonly Entity[]): EditorRecordId[] {
        return entities.map(entity => this.recordIdOf(entity));
    }

    public recordRefsOf(entities: readonly Entity[]): (EditorRecordRef | null)[] {
        const sceneOf = this.membership.sceneLookup();
        return entities.map(entity => {
            const recordId = this.recordIdOf(entity);
            return recordId === null ? null : {sceneId: sceneOf(entity), recordId};
        });
    }

    private forgetAllBut(live: ReadonlySet<Entity>): void {
        for (const entity of [...this.held.keys()]) if (!live.has(entity)) this.held.delete(entity);
    }
}
