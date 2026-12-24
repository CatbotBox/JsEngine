import type {Entity, World} from "../../engine/core";
import {FIRST_SCENE_ENTITY_ID, nextEntityIdOf, nextIdAfter, sceneEntitiesInCreationOrder, withNextEntityId} from "../../engine/scene";
import type {SceneDocument, SceneSaveOptions} from "../../engine/scene";
import type {EditorNextRecordId, EditorRecordId, EditorRecordRef} from "../editorProtocol";
import type {SceneMembership} from "./sceneMembership";

interface HeldRecordId {
    readonly sceneId: number;
    readonly recordId: number;
}

export function uniqueRecordIds(heldIds: readonly (EditorRecordId | undefined)[], lowestNew: number = FIRST_SCENE_ENTITY_ID): number[] {
    const taken = new Set<number>();
    const kept = heldIds.map(id => {
        if (id === null || id === undefined || taken.has(id)) return undefined;
        taken.add(id);
        return id;
    });
    let next = nextIdAfter(taken, lowestNew);
    return kept.map(id => id ?? next++);
}

export class SceneRecordIds {
    public readonly saveOptions: SceneSaveOptions = {recordIdsOf: entities => uniqueRecordIds(this.recordIdsOf(entities))};
    private changes = 0;
    private readonly held = new Map<Entity, HeldRecordId>();
    private readonly lowestNewByScene = new Map<number, number>();

    public constructor(private readonly world: World, private readonly membership: SceneMembership) {
    }

    public get version(): number {
        return this.changes;
    }

    public clear(): void {
        this.changes++;
        this.held.clear();
        this.lowestNewByScene.clear();
    }

    public adoptDocument(sceneId: number, entities: readonly Entity[], document: SceneDocument): void {
        this.adopt(entities, document.entities.map(record => record.id));
        this.lowestNewByScene.set(sceneId, nextEntityIdOf(document));
    }

    public continueFrom(nextRecordIds: readonly EditorNextRecordId[]): void {
        for (const {sceneId, nextRecordId} of nextRecordIds) this.raiseLowestNew(sceneId, nextRecordId);
    }

    public nextRecordIds(): EditorNextRecordId[] {
        const nextByScene = new Map(this.lowestNewByScene);
        for (const {sceneId, recordId} of this.held.values()) nextByScene.set(sceneId, nextIdAfter([recordId], nextByScene.get(sceneId)));
        return [...nextByScene].map(([sceneId, nextRecordId]) => ({sceneId, nextRecordId}));
    }

    public withNextId(document: SceneDocument, sceneId: number): SceneDocument {
        return withNextEntityId(document, this.lowestNewByScene.get(sceneId) ?? FIRST_SCENE_ENTITY_ID);
    }

    public adopt(entities: readonly Entity[], recordIds: readonly EditorRecordId[]): void {
        if (recordIds.length !== entities.length) throw new Error(`${recordIds.length} record ids were given for ${entities.length} entities`);
        const sceneOf = this.membership.sceneLookup();
        this.changes++;
        entities.forEach((entity, index) => {
            const recordId = recordIds[index];
            if (recordId === null) this.held.delete(entity);
            else this.held.set(entity, {sceneId: sceneOf(entity), recordId});
        });
    }

    public assignMissing(): void {
        const entities = sceneEntitiesInCreationOrder(this.world);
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
            if (held !== undefined && held.sceneId !== sceneId) this.retire(held);
            if (held === undefined || used.has(held.recordId)) {
                unnumbered.push(entity);
                continue;
            }
            used.add(held.recordId);
            this.held.set(entity, {sceneId, recordId: held.recordId});
        }
        const nextByScene = new Map<number, number>();
        for (const entity of unnumbered) {
            const sceneId = sceneOf(entity);
            const recordId = nextByScene.get(sceneId) ?? nextIdAfter(usedIn(sceneId), this.lowestNewByScene.get(sceneId));
            nextByScene.set(sceneId, nextIdAfter([recordId]));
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

    private raiseLowestNew(sceneId: number, nextRecordId: number): void {
        this.lowestNewByScene.set(sceneId, Math.max(nextRecordId, this.lowestNewByScene.get(sceneId) ?? FIRST_SCENE_ENTITY_ID));
    }

    private retire({sceneId, recordId}: HeldRecordId): void {
        this.raiseLowestNew(sceneId, nextIdAfter([recordId]));
    }

    private forgetAllBut(live: ReadonlySet<Entity>): void {
        for (const [entity, held] of [...this.held]) {
            if (live.has(entity)) continue;
            this.retire(held);
            this.held.delete(entity);
        }
    }
}
