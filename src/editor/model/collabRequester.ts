import type {Entity} from "../../engine/core";
import {parseSceneDocument} from "../../engine/scene/sceneDocument";
import type {
    AddComponentRequest,
    CreateEntityRequest,
    DestroyEntityRequest,
    DuplicateEntitiesRequest,
    EditorEntityDetails,
    EditorOp,
    EditorRequest,
    EditorResult,
    EditorResultOf,
    InstantiateEntitiesRequest,
    InstantiateEntitiesResult,
    RemoveComponentRequest,
    SetFieldRequest,
    SetFieldsRequest,
    SetFieldsResult,
} from "../editorProtocol";
import type {CollabFieldEdit, CollabInstantiate, CollabOperation, CollabRecordId} from "../project/collabProtocol";
import {destroyInverseOf, instantiateInverseOf, mappedEntityRefs, mappedFieldValues, reparentInverseOf, sendableFields, toRecordIds, transformOf} from "./collabOperations";
import type {CollabWorld} from "./collabOperations";
import {HOLDS_NO_ENTITIES, PARENT_TYPE_NAME} from "./undoStack";
import type {EditorRequester} from "./undoStack";

export interface OwnOperationSink {
    readonly relaying: boolean;

    allocateRecordIds(path: string, count: number): Promise<CollabRecordId[]>;

    sent(path: string, op: CollabOperation, inverse: readonly CollabOperation[]): void;

    notShared(what: string): void;
}

export const PREFAB_REVERTS = "Prefab reverts";
export const SCENE_RESOURCE_EDITS = "Scene resource edits";
export const MOVES_BETWEEN_SCENES = "Moves between scenes";

const READ_ONLY_OPS: ReadonlySet<EditorOp> = new Set<EditorOp>([
    "describeSchemas", "listEntities", "getEntity", "getField", "serializeEntities", "getPrefabOverrides", "getEntitySystems", "listSystems", "getSystem",
    "pickEntities", "setEditorCamera", "getViewInfo", "setSelection", "exportSnapshot", "describeAssetTypes", "getTickStats", "getResource", "listSettings",
    "defaultResourceFields", "getNetworkStats",
]);
const NO_INVERSE: readonly CollabOperation[] = [];
const FIRST = 0;

export class CollabRequester implements EditorRequester {
    public constructor(private readonly world: CollabWorld, private readonly sink: OwnOperationSink) {
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        if (READ_ONLY_OPS.has(request.op)) return this.world.raw.request(request);
        if (!this.sink.relaying) return this.forwardedStructural(request);
        return this.relayed(request) as Promise<EditorResultOf<R>>;
    }

    private async forwardedStructural<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        try {
            return await this.world.raw.request(request);
        } finally {
            this.world.records.invalidate();
        }
    }

    private async relayed(request: EditorRequest): Promise<EditorResult> {
        switch (request.op) {
            case "setFields":
                return await this.setFields(request);
            case "setField":
                return request.typeName === PARENT_TYPE_NAME ? await this.reparented(request.entity, () => this.world.raw.request(request)) : await this.setField(request);
            case "renameEntity":
                return await this.withTarget(request.entity, () => this.world.raw.request(request), target => ({kind: "rename", target, name: request.name}));
            case "setEnabled":
                return await this.withTarget(request.entity, () => this.world.raw.request(request), target => ({kind: "setEnabled", target, enabled: request.enabled}));
            case "addComponent":
                return await this.addComponent(request);
            case "removeComponent":
                return await this.removeComponent(request);
            case "createEntity":
                return await this.createEntity(request);
            case "duplicateEntities":
                return {roots: await this.duplicate(request)};
            case "instantiateEntities":
                return await this.instantiate(request);
            case "destroyEntity":
                return await this.destroy(request);
            case "setParent":
                return await this.reparented(request.entity, () => this.world.raw.request(request));
            case "revertPrefabInstance":
                this.sink.notShared(PREFAB_REVERTS);
                return await this.forwardedStructural(request);
            case "setResourceField":
            case "addResource":
            case "removeResource":
                this.sink.notShared(SCENE_RESOURCE_EDITS);
                return await this.forwardedStructural(request);
            default:
                return await this.forwardedStructural(request);
        }
    }

    private async withTarget<T>(entity: Entity, forward: () => Promise<T>, opOf: (target: CollabRecordId) => CollabOperation): Promise<T> {
        await this.world.records.ensure();
        const ref = this.world.records.refOf(entity);
        const result = await forward();
        if (ref !== undefined) this.sink.sent(ref.path, opOf(ref.recordId), NO_INVERSE);
        return result;
    }

    private async setFields(request: SetFieldsRequest): Promise<SetFieldsResult> {
        const {records} = this.world;
        await records.ensure();
        const result = await this.world.raw.request(request);
        const byPath = new Map<string, CollabFieldEdit[]>();
        for (const edit of request.edits) {
            const ref = records.refOf(edit.entity);
            if (ref === undefined) continue;
            const shape = this.world.entityShapes(edit.typeName).get(edit.key) ?? HOLDS_NO_ENTITIES;
            let edits = byPath.get(ref.path);
            if (edits === undefined) byPath.set(ref.path, edits = []);
            edits.push({target: ref.recordId, typeName: edit.typeName, key: edit.key, value: mappedEntityRefs(edit.value, shape, toRecordIds(records, ref.path))});
        }
        for (const [path, edits] of byPath) this.sink.sent(path, {kind: "setFields", edits}, NO_INVERSE);
        return result;
    }

    private async setField(request: SetFieldRequest): Promise<EditorResult> {
        const {records} = this.world;
        return await this.withTarget(request.entity, () => this.world.raw.request(request), target => {
            const path = records.pathOf(request.entity)!;
            const shape = this.world.entityShapes(request.typeName).get(request.key) ?? HOLDS_NO_ENTITIES;
            return {kind: "setFields", edits: [{target, typeName: request.typeName, key: request.key, value: mappedEntityRefs(request.value, shape, toRecordIds(records, path))}]};
        });
    }

    private async addComponent(request: AddComponentRequest): Promise<EditorEntityDetails> {
        const {records} = this.world;
        return await this.withTarget(request.entity, () => this.world.raw.request(request), target => {
            const path = records.pathOf(request.entity)!;
            const values = mappedFieldValues(request.values ?? {}, this.world.entityShapes(request.typeName), toRecordIds(records, path));
            return {kind: "addComponent", target, typeName: request.typeName, values};
        });
    }

    private async removeComponent(request: RemoveComponentRequest): Promise<EditorEntityDetails> {
        const {records} = this.world;
        await records.ensure();
        const ref = records.refOf(request.entity);
        if (ref === undefined) return await this.world.raw.request(request);
        const details = await this.world.raw.request({op: "getEntity", entity: request.entity});
        const component = details.components.find(candidate => candidate.typeName === request.typeName);
        const result = await this.world.raw.request(request);
        const values = component === undefined ? {} : mappedFieldValues(sendableFields(component.fields), this.world.entityShapes(request.typeName), toRecordIds(records, ref.path));
        this.sink.sent(ref.path, {kind: "removeComponent", target: ref.recordId, typeName: request.typeName}, [{kind: "addComponent", target: ref.recordId, typeName: request.typeName, values}]);
        return result;
    }

    private async destroy(request: DestroyEntityRequest): Promise<EditorResult> {
        const {records} = this.world;
        await records.ensure();
        const ref = records.refOf(request.entity);
        if (ref === undefined) return await this.forwardedStructural(request);
        const inverse = await destroyInverseOf(this.world, ref.path, request.entity);
        const result = await this.forwardedStructural(request);
        this.sink.sent(ref.path, {kind: "destroy", target: ref.recordId}, inverse);
        return result;
    }

    private async reparented<T>(entity: Entity, forward: () => Promise<T>): Promise<T> {
        const {records} = this.world;
        await records.ensure();
        const before = records.refOf(entity);
        if (before === undefined) return await this.invalidatingAfter(forward);
        const inverse = await reparentInverseOf(this.world, before.path, entity, before.recordId);
        const result = await this.invalidatingAfter(forward);
        await records.refresh();
        const after = records.refOf(entity);
        const parent = records.parentOf(entity);
        const parentRef = parent === null ? undefined : records.refOf(parent);
        if (after === undefined || after.path !== before.path || (parent !== null && parentRef?.path !== before.path)) {
            this.sink.notShared(MOVES_BETWEEN_SCENES);
            return result;
        }
        this.sink.sent(after.path, {
            kind: "reparent",
            target: after.recordId,
            parent: parentRef?.recordId ?? null,
            after: records.afterOf(entity),
            transform: await transformOf(this.world, entity),
        }, inverse);
        return result;
    }

    private async invalidatingAfter<T>(forward: () => Promise<T>): Promise<T> {
        try {
            return await forward();
        } finally {
            this.world.records.invalidate();
        }
    }

    private pathForNewRoots(parent: Entity | null, sceneOrNone: {readonly path: string | null} | undefined): string | undefined {
        const {records} = this.world;
        if (parent !== null) return records.pathOf(parent);
        return sceneOrNone === undefined ? records.activeScenePath() : sceneOrNone.path ?? undefined;
    }

    private async createEntity(request: CreateEntityRequest): Promise<EditorEntityDetails> {
        const {records} = this.world;
        await records.ensure();
        const path = this.pathForNewRoots(request.parent ?? null, undefined);
        if (path === undefined) return await this.forwardedStructural(request);
        const recordIds = await this.sink.allocateRecordIds(path, 1);
        const created = await this.forwardedStructural(request);
        const root = await this.renumbered(path, created.entity, recordIds);
        return await this.world.raw.request({op: "getEntity", entity: root});
    }

    private async duplicate(request: DuplicateEntitiesRequest): Promise<Entity[]> {
        const {records} = this.world;
        const {roots} = await this.forwardedStructural(request);
        const renumbered: Entity[] = [];
        for (const root of roots) {
            await records.ensure();
            const path = records.pathOf(root);
            renumbered.push(path === undefined ? root : await this.renumbered(path, root, undefined));
        }
        return renumbered;
    }

    private async renumbered(path: string, root: Entity, allocatedOrNone: CollabRecordId[] | undefined): Promise<Entity> {
        const {records, raw} = this.world;
        const serialized = await raw.request({op: "serializeEntities", entities: [root]});
        const recordIds = allocatedOrNone !== undefined && allocatedOrNone.length === serialized.recordIds.length
            ? allocatedOrNone
            : await this.sink.allocateRecordIds(path, serialized.recordIds.length);
        await records.refresh();
        const summary = records.summaryOf(root);
        const sceneId = records.sceneIdOf(path);
        if (summary === undefined || sceneId === undefined) return root;
        await this.forwardedStructural({op: "destroyEntity", entity: root});
        const placed: InstantiateEntitiesRequest = {op: "instantiateEntities", documentText: serialized.documentText, parent: summary.parent, siblingIndex: summary.siblingIndex, recordIds};
        const created = await this.forwardedStructural(summary.parent === null ? {...placed, scene: {id: sceneId, path}} : placed);
        await this.sendInstantiated(path, serialized.documentText, created, summary.parent, null);
        return created.roots[FIRST];
    }

    private async instantiate(request: InstantiateEntitiesRequest): Promise<InstantiateEntitiesResult> {
        const {records} = this.world;
        await records.ensure();
        const parent = request.parent ?? null;
        const path = this.pathForNewRoots(parent, request.scene);
        if (path === undefined) return await this.forwardedStructural(request);
        const given = request.recordIds ?? parseSceneDocument(request.documentText).entities.map(() => null);
        const missing = given.filter(recordId => recordId === null).length;
        const allocated = missing === 0 ? [] : await this.sink.allocateRecordIds(path, missing);
        const recordIds = given.map(recordId => recordId ?? allocated.shift()!);
        const created = await this.forwardedStructural({...request, recordIds});
        await this.sendInstantiated(path, request.documentText, created, parent, request.prefabSourcePath ?? null);
        return created;
    }

    private async sendInstantiated(path: string, documentText: string, created: InstantiateEntitiesResult, parent: Entity | null, prefabSourcePath: string | null): Promise<void> {
        const {records} = this.world;
        const recordIds = created.recordIds.filter((recordId): recordId is CollabRecordId => recordId !== null);
        const first = created.roots[FIRST];
        if (recordIds.length !== created.recordIds.length || first === undefined) return;
        await records.refresh();
        const op: CollabInstantiate = {
            kind: "instantiate",
            documentText,
            recordIds,
            parent: parent === null ? null : records.recordIdIn(path, parent),
            after: records.afterOf(first),
            prefabSourcePath,
        };
        this.sink.sent(path, op, instantiateInverseOf(created.roots, created.entities, created.recordIds));
    }
}
