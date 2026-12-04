import type {Entity} from "../../engine/core";
import {NO_SCENE_ID} from "../../engine/scene/sceneInstance";
import {FIRST_SCENE_ENTITY_ID} from "../../engine/scene/sceneDocument";
import type {EditorEntitySummary, EditorSceneRef, ListEntitiesResult} from "../editorProtocol";
import type {CollabRecordId, CollabRecordRef} from "../project/collabProtocol";
import type {EditorRequester} from "./undoStack";

const HIGHEST_OF_NO_RECORD_IDS = FIRST_SCENE_ENTITY_ID - 1;
const NOT_FOUND = -1;

function bySiblingIndex(a: EditorEntitySummary, b: EditorEntitySummary): number {
    return a.siblingIndex - b.siblingIndex;
}

export class CollabRecords {
    private summaries = new Map<Entity, EditorEntitySummary>();
    private entitiesByPath = new Map<string, Map<CollabRecordId, Entity>>();
    private pathsBySceneId = new Map<number, string | null>();
    private sceneIdsByPath = new Map<string, number>();
    private activeSceneId = NO_SCENE_ID;
    private all: readonly EditorEntitySummary[] = [];
    private current = false;

    public constructor(private readonly requester: EditorRequester, private readonly shown: () => void = () => undefined) {
    }

    public invalidate(): void {
        this.current = false;
    }

    public async ensure(): Promise<void> {
        if (!this.current) await this.refresh();
    }

    public async refresh(): Promise<void> {
        this.show(await this.requester.request({op: "listEntities"}));
    }

    public show(listing: ListEntitiesResult): void {
        this.all = listing.entities;
        this.activeSceneId = listing.activeSceneId;
        this.pathsBySceneId = new Map(listing.scenes.map((scene: EditorSceneRef) => [scene.id, scene.path]));
        this.sceneIdsByPath = new Map(listing.scenes.flatMap(scene => scene.path === null ? [] : [[scene.path, scene.id] as const]));
        this.summaries = new Map(listing.entities.map(summary => [summary.entity, summary]));
        this.entitiesByPath = new Map();
        for (const summary of listing.entities) {
            const path = this.pathOfScene(summary.sceneId);
            if (path === undefined || summary.recordId === null) continue;
            let byRecord = this.entitiesByPath.get(path);
            if (byRecord === undefined) this.entitiesByPath.set(path, byRecord = new Map());
            if (!byRecord.has(summary.recordId)) byRecord.set(summary.recordId, summary.entity);
        }
        this.current = true;
        this.shown();
    }

    public pathOfScene(sceneId: number): string | undefined {
        const resolved = sceneId === NO_SCENE_ID ? this.activeSceneId : sceneId;
        return this.pathsBySceneId.get(resolved) ?? undefined;
    }

    public activeScenePath(): string | undefined {
        return this.pathOfScene(this.activeSceneId);
    }

    public sceneIdOf(path: string): number | undefined {
        return this.sceneIdsByPath.get(path);
    }

    public isLoaded(path: string): boolean {
        return this.sceneIdsByPath.has(path);
    }

    public summaryOf(entity: Entity): EditorEntitySummary | undefined {
        return this.summaries.get(entity);
    }

    public pathOf(entity: Entity): string | undefined {
        const summary = this.summaries.get(entity);
        return summary === undefined ? undefined : this.pathOfScene(summary.sceneId);
    }

    public refOf(entity: Entity): CollabRecordRef | undefined {
        const summary = this.summaries.get(entity);
        const path = summary === undefined ? undefined : this.pathOfScene(summary.sceneId);
        return path === undefined || summary === undefined || summary.recordId === null ? undefined : {path, recordId: summary.recordId};
    }

    public recordIdIn(path: string, entity: Entity): CollabRecordId | null {
        const ref = this.refOf(entity);
        return ref === undefined || ref.path !== path ? null : ref.recordId;
    }

    public entityOf(path: string, recordId: CollabRecordId): Entity | undefined {
        return this.entitiesByPath.get(path)?.get(recordId);
    }

    public highestRecordId(path: string): number {
        let highest = HIGHEST_OF_NO_RECORD_IDS;
        for (const recordId of this.entitiesByPath.get(path)?.keys() ?? []) highest = Math.max(highest, recordId);
        return highest;
    }

    public parentOf(entity: Entity): Entity | null {
        return this.summaries.get(entity)?.parent ?? null;
    }

    public subtreeSize(root: Entity): number {
        const inSubtree = new Set<Entity>([root]);
        let grew = true;
        while (grew) {
            grew = false;
            for (const summary of this.all) {
                if (summary.parent === null || inSubtree.has(summary.entity) || !inSubtree.has(summary.parent)) continue;
                inSubtree.add(summary.entity);
                grew = true;
            }
        }
        return inSubtree.size;
    }

    public listed(): readonly EditorEntitySummary[] {
        return this.all;
    }

    public loadedPaths(): string[] {
        return [...this.sceneIdsByPath.keys()];
    }

    public afterOf(entity: Entity): CollabRecordId | null {
        const summary = this.summaries.get(entity);
        if (summary === undefined) return null;
        const path = this.pathOfScene(summary.sceneId);
        if (path === undefined) return null;
        const siblings = this.sameSceneSiblings(path, summary.parent, undefined);
        const index = siblings.findIndex(sibling => sibling.entity === entity);
        return index <= 0 ? null : siblings[index - 1].recordId;
    }

    public siblingIndexFor(path: string, parent: Entity | null, after: CollabRecordId | null, moving: Entity | undefined): number | undefined {
        const siblings = this.siblingsOf(parent, moving);
        if (after !== null) {
            const anchor = this.entityOf(path, after);
            const index = anchor === undefined ? NOT_FOUND : siblings.findIndex(sibling => sibling.entity === anchor);
            return index === NOT_FOUND ? undefined : index + 1;
        }
        if (parent !== null) return 0;
        const first = siblings.findIndex(sibling => this.pathOfScene(sibling.sceneId) === path);
        return first === NOT_FOUND ? undefined : first;
    }

    private siblingsOf(parent: Entity | null, moving: Entity | undefined): EditorEntitySummary[] {
        return this.all.filter(summary => summary.parent === parent && summary.entity !== moving).sort(bySiblingIndex);
    }

    private sameSceneSiblings(path: string, parent: Entity | null, moving: Entity | undefined): EditorEntitySummary[] {
        return this.siblingsOf(parent, moving).filter(summary => this.pathOfScene(summary.sceneId) === path);
    }
}
