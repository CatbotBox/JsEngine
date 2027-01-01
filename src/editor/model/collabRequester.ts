import type {Entity} from "../../engine/core";
import {tilesPutBack} from "../../engine/tileMaps/tilePainting";
import type {ReplacedRun} from "../../engine/tileMaps/tilePainting";
import {parseSceneDocument} from "../../engine/scene/sceneDocument";
import type {
    AddComponentRequest,
    AddResourceRequest,
    CreateEntityRequest,
    DestroyEntityRequest,
    EditorEntityDetails,
    EditorFieldEdit,
    EditorRequest,
    EditorResourceDetails,
    EditorResult,
    EditorResultOf,
    InstantiateEntitiesRequest,
    InstantiateEntitiesResult,
    PaintTilesRequest,
    PaintTilesResult,
    PrefabOverridesResult,
    RemoveComponentRequest,
    RemoveResourceRequest,
    RevertPrefabInstanceRequest,
    SetFieldRequest,
    SetFieldResult,
    SetFieldsRequest,
    SetFieldsResult,
    SetResourceFieldRequest,
    UpdatePrefabInstancesRequest,
    UpdatePrefabInstancesResult,
} from "../editorProtocol";
import type {CollabFieldEdit, CollabInstantiate, CollabMoveToScene, CollabOperation, CollabPaintTiles, CollabRecordId, CollabRecordRef, CollabReparent} from "../project/collabProtocol";
import {
    destroyInverseOf,
    documentRootIndex,
    instantiateInverseOf,
    mappedEntityRefs,
    mappedFieldValues,
    NO_INVERSE,
    onPath,
    paintInverseOf,
    reparentInverseOf,
    sendableFields,
    tileFieldsInverseOf,
    toRecordIds,
} from "./collabOperations";
import type {CollabPathedOperation, CollabWorld} from "./collabOperations";
import {isTileField} from "./collabPaints";
import {piecesOf} from "./tilePieces";
import {transformOf} from "./entityTransforms";
import {isReadOnlyOp} from "./requestKinds";
import {HOLDS_NO_ENTITIES, PARENT_TYPE_NAME} from "./undoStack";
import type {EditorRequester} from "./undoStack";

export interface OwnOperationSink {
    readonly relaying: boolean;

    allocateRecordIds(path: string, count: number): Promise<CollabRecordId[]>;

    sent(path: string, op: CollabOperation, inverse: readonly CollabPathedOperation[]): void;

    sentInServerOrder(path: string, op: CollabOperation): Promise<void>;
}

interface SubtreeBeforeMove {
    readonly from: CollabRecordRef;
    readonly recordIds: readonly CollabRecordId[];
    readonly placement: CollabReparent;
}

const FIRST = 0;
const ONE_ROOT = 1;
const NONE_CREATED = 0;
const NO_RECORD_IDS: readonly CollabRecordId[] = [];

function prefabChildrenOf(documentText: string): number {
    return Math.max(parseSceneDocument(documentText).entities.length - ONE_ROOT, NONE_CREATED);
}

function assignedRecordIds(recordIds: readonly (CollabRecordId | null)[]): CollabRecordId[] | undefined {
    const assigned = recordIds.filter((recordId): recordId is CollabRecordId => recordId !== null);
    return assigned.length === recordIds.length ? assigned : undefined;
}

export class CollabRequester implements EditorRequester {
    public constructor(private readonly world: CollabWorld, private readonly sink: OwnOperationSink) {
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        if (isReadOnlyOp(request.op)) return this.world.raw.request(request);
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
            case "paintTiles":
                return await this.paintTiles(request);
            case "setField":
                return request.typeName === PARENT_TYPE_NAME
                    ? await this.reparented(request.entity, typeof request.value === "number" ? request.value as Entity : null, () => this.world.raw.request(request))
                    : await this.setField(request);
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
            case "instantiateEntities":
                return await this.instantiate(request);
            case "destroyEntity":
                return await this.destroy(request);
            case "setParent":
                return await this.reparented(request.entity, request.parent, () => this.world.raw.request(request));
            case "revertPrefabInstance":
                return await this.revertPrefab(request);
            case "updatePrefabInstances":
                return await this.updatePrefabInstances(request);
            case "setResourceField":
                return await this.setResourceField(request);
            case "addResource":
                return await this.addResource(request);
            case "removeResource":
                return await this.removeResource(request);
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
        const inverses = await this.tileInverses(request.edits);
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
        for (const [path, edits] of byPath) this.sink.sent(path, {kind: "setFields", edits}, inverses.get(path) ?? NO_INVERSE);
        return result;
    }

    private async tileInverses(edits: readonly EditorFieldEdit[]): Promise<ReadonlyMap<string, readonly CollabPathedOperation[]>> {
        const inverses = new Map<string, readonly CollabPathedOperation[]>(), tileEdits = edits.filter(({typeName, key}) => isTileField(typeName, key));
        for (const path of new Set(tileEdits.flatMap(({entity}) => this.world.records.refOf(entity)?.path ?? []))) {
            inverses.set(path, await tileFieldsInverseOf(this.world, path, tileEdits.filter(({entity}) => this.world.records.refOf(entity)?.path === path)));
        }
        return inverses;
    }

    private async paintTiles(request: PaintTilesRequest): Promise<PaintTilesResult> {
        const {records, raw} = this.world, {entity, size, mostReplaced} = request, pieces = piecesOf(request.runs), last = pieces.length - 1;
        await records.ensure();
        const ref = records.refOf(entity), painted: PaintTilesResult[] = [], replaced: ReplacedRun[] = [];
        for (const [index, runs] of pieces.entries()) {
            const piece = await raw.request({op: "paintTiles", entity, runs, ...size === undefined || index < last ? {} : {size}, ...mostReplaced === undefined ? {} : {mostReplaced: mostReplaced - replaced.length}});
            if (piece.isRefused) {
                for (const before of painted.reverse()) await raw.request({op: "paintTiles", entity, runs: tilesPutBack(before.replaced), ...before.sizeBefore === undefined ? {} : {size: before.sizeBefore}});
                return piece;
            }
            painted.push(piece);
            for (const run of piece.replaced) replaced.push(run);
        }
        for (const [index, piece] of painted.entries()) {
            if (ref === undefined || piece.replaced.length === 0 && piece.sizeBefore === undefined) continue;
            const op: CollabPaintTiles = {kind: "paintTiles", target: ref.recordId, runs: pieces[index], ...size === undefined || index < last ? {} : {size}};
            this.sink.sent(ref.path, op, paintInverseOf(ref.path, ref.recordId, piece));
        }
        const sizeBefore = painted.find(piece => piece.sizeBefore !== undefined)?.sizeBefore;
        return {replaced, reachedLimit: painted.some(piece => piece.reachedLimit), isRefused: false, ...sizeBefore === undefined ? {} : {sizeBefore}};
    }

    private async setField(request: SetFieldRequest): Promise<EditorResult> {
        const {records} = this.world;
        if (isTileField(request.typeName, request.key)) return {value: (await this.setFields({op: "setFields", edits: [request]})).values[FIRST]};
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
        this.sink.sent(ref.path, {kind: "removeComponent", target: ref.recordId, typeName: request.typeName}, onPath(ref.path, [{kind: "addComponent", target: ref.recordId, typeName: request.typeName, values}]));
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

    private async subtreeBeforeMove(entity: Entity, from: CollabRecordRef, placement: CollabReparent): Promise<SubtreeBeforeMove | undefined> {
        const serialized = await this.world.raw.request({op: "serializeEntities", entities: [entity]});
        const recordIds = assignedRecordIds(serialized.recordIds);
        return recordIds === undefined ? undefined : {from, recordIds, placement};
    }

    private async reparented<T>(entity: Entity, parentOrNull: Entity | null, forward: () => Promise<T>): Promise<T> {
        const {records} = this.world;
        await records.ensure();
        const before = records.refOf(entity);
        if (before === undefined) return await this.invalidatingAfter(forward);
        const inverse = await reparentInverseOf(this.world, before.path, entity, before.recordId);
        const targetPath = parentOrNull === null ? before.path : records.pathOf(parentOrNull);
        const placement = inverse[FIRST]?.op;
        const moving = targetPath !== undefined && targetPath !== before.path && placement?.kind === "reparent"
            ? await this.subtreeBeforeMove(entity, before, placement)
            : undefined;
        const result = await this.invalidatingAfter(forward);
        await records.refresh();
        const after = records.refOf(entity);
        const parent = records.parentOf(entity);
        if (moving !== undefined && targetPath !== undefined && after !== undefined) {
            await this.movedBetweenScenes(entity, moving, targetPath, parent);
            return result;
        }
        const parentRef = parent === null ? undefined : records.refOf(parent);
        if (after === undefined || after.path !== before.path || (parent !== null && parentRef?.path !== before.path)) return result;
        this.sink.sent(after.path, {
            kind: "reparent",
            target: after.recordId,
            parent: parentRef?.recordId ?? null,
            after: records.afterOf(entity),
            transform: await transformOf(this.world.raw, entity),
        }, inverse);
        return result;
    }

    private async movedBetweenScenes(entity: Entity, moving: SubtreeBeforeMove, targetPath: string, parent: Entity | null): Promise<void> {
        const {records, raw} = this.world;
        const serialized = await raw.request({op: "serializeEntities", entities: [entity]});
        const recordIds = await this.sink.allocateRecordIds(targetPath, serialized.recordIds.length);
        await raw.request({op: "renumberSubtree", entity, recordIds});
        records.invalidate();
        await records.refresh();
        const parentId = parent === null ? null : records.recordIdIn(targetPath, parent);
        const after = records.afterOf(entity);
        const back: CollabMoveToScene = {
            kind: "moveToScene",
            target: recordIds[documentRootIndex(parseSceneDocument(serialized.documentText))],
            scene: moving.from.path,
            parent: moving.placement.parent,
            after: moving.placement.after,
            recordIds: moving.recordIds,
            transform: moving.placement.transform,
        };
        const moved: CollabMoveToScene = {kind: "moveToScene", target: moving.from.recordId, scene: targetPath, parent: parentId, after, recordIds, transform: await transformOf(this.world.raw, entity)};
        const arrived: CollabInstantiate = {kind: "instantiate", documentText: serialized.documentText, recordIds, parent: parentId, after, prefabSourcePath: null};
        this.sink.sent(moving.from.path, moved, [{path: targetPath, op: back}]);
        this.sink.sent(targetPath, arrived, NO_INVERSE);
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
        const [recordId] = await this.sink.allocateRecordIds(path, 1);
        const sceneId = records.sceneIdOf(path);
        const created = await this.forwardedStructural(sceneId === undefined ? {...request, recordId} : {...request, recordId, scene: {id: sceneId, path}});
        const {documentText, entities, recordIds} = await this.world.raw.request({op: "serializeEntities", entities: [created.entity]});
        await this.sendInstantiated(path, documentText, {roots: [created.entity], entities, recordIds}, request.parent ?? null, null);
        return created;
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
        const sceneId = records.sceneIdOf(path);
        const placed: InstantiateEntitiesRequest = parent === null && request.scene === undefined && sceneId !== undefined ? {...request, recordIds, scene: {id: sceneId, path}} : {...request, recordIds};
        const created = await this.forwardedStructural(placed);
        await this.sendInstantiated(path, request.documentText, created, parent, request.prefabSourcePath ?? null);
        return created;
    }

    private async sendInstantiated(path: string, documentText: string, created: Pick<InstantiateEntitiesResult, "roots" | "entities" | "recordIds">, parent: Entity | null, prefabSourcePath: string | null): Promise<void> {
        const {records} = this.world;
        const recordIds = assignedRecordIds(created.recordIds);
        const first = created.roots[FIRST];
        if (recordIds === undefined || first === undefined) return;
        await records.refresh();
        const op: CollabInstantiate = {
            kind: "instantiate",
            documentText,
            recordIds,
            parent: parent === null ? null : records.recordIdIn(path, parent),
            after: records.afterOf(first),
            prefabSourcePath,
        };
        this.sink.sent(path, op, instantiateInverseOf(path, created.roots, created.entities, created.recordIds));
    }

    private async revertPrefab(request: RevertPrefabInstanceRequest): Promise<PrefabOverridesResult> {
        const {records, raw} = this.world;
        await records.ensure();
        const ref = records.refOf(request.entity);
        if (ref === undefined) return await this.forwardedStructural(request);
        const {sourcePath} = await raw.request({op: "getPrefabOverrides", entity: request.entity});
        const documentText = await this.world.readProjectText(sourcePath);
        const created = prefabChildrenOf(documentText);
        const recordIds = created === NONE_CREATED ? NO_RECORD_IDS : await this.sink.allocateRecordIds(ref.path, created);
        await this.sink.sentInServerOrder(ref.path, {kind: "revertPrefab", target: ref.recordId, paths: request.paths ?? null, documentText, recordIds});
        await records.ensure();
        const root = records.entityOf(ref.path, ref.recordId);
        return root === undefined ? {sourcePath, overrides: [], entities: []} : await raw.request({op: "getPrefabOverrides", entity: root});
    }

    private async updatePrefabInstances(request: UpdatePrefabInstancesRequest): Promise<UpdatePrefabInstancesResult> {
        const {records, raw} = this.world;
        await records.ensure();
        const instances = records.listed().filter(summary => summary.prefabSourcePath === request.sourcePath);
        const createdPerInstance = prefabChildrenOf(request.documentText);
        const countsByPath = new Map<string, number>();
        const unsharedSceneIds = new Set<number>();
        for (const summary of instances) {
            const path = records.pathOfScene(summary.sceneId);
            if (path === undefined) unsharedSceneIds.add(summary.sceneId);
            else countsByPath.set(path, (countsByPath.get(path) ?? NONE_CREATED) + 1);
        }
        if (unsharedSceneIds.size > 0) {
            const scenes = [...unsharedSceneIds].map(sceneId => ({sceneId, recordIds: NO_RECORD_IDS}));
            await this.forwardedStructural({op: "updatePrefabInstances", sourcePath: request.sourcePath, documentText: request.documentText, scenes});
        }
        for (const [path, count] of countsByPath) {
            const created = count * createdPerInstance;
            const recordIds = created === NONE_CREATED ? NO_RECORD_IDS : await this.sink.allocateRecordIds(path, created);
            await this.sink.sentInServerOrder(path, {kind: "updatePrefab", sourcePath: request.sourcePath, documentText: request.documentText, recordIds});
        }
        if (instances.length === 0) await raw.request(request);
        return {updated: instances.map(summary => summary.entity)};
    }

    private async setResourceField(request: SetResourceFieldRequest): Promise<SetFieldResult> {
        const {records} = this.world;
        await records.ensure();
        const path = records.activeScenePath();
        const result = await this.world.raw.request(request);
        if (path === undefined) return result;
        const shape = this.world.resourceShapes(request.typeName).get(request.key) ?? HOLDS_NO_ENTITIES;
        this.sink.sent(path, {kind: "setResource", typeName: request.typeName, key: request.key, value: mappedEntityRefs(request.value, shape, toRecordIds(records, path))}, NO_INVERSE);
        return result;
    }

    private resourceFieldsIn(path: string, details: EditorResourceDetails): ReturnType<typeof mappedFieldValues> {
        return mappedFieldValues(sendableFields(details.fields), this.world.resourceShapes(details.typeName), toRecordIds(this.world.records, path));
    }

    private async addResource(request: AddResourceRequest): Promise<EditorResourceDetails> {
        const {records} = this.world;
        await records.ensure();
        const path = records.activeScenePath();
        const added = await this.world.raw.request(request);
        if (path !== undefined) {
            this.sink.sent(path, {kind: "addResource", typeName: request.typeName, fields: this.resourceFieldsIn(path, added)}, onPath(path, [{kind: "removeResource", typeName: request.typeName}]));
        }
        return added;
    }

    private async removeResource(request: RemoveResourceRequest): Promise<EditorResourceDetails> {
        const {records} = this.world;
        await records.ensure();
        const path = records.activeScenePath();
        const removed = await this.world.raw.request(request);
        if (path !== undefined) {
            this.sink.sent(path, {kind: "removeResource", typeName: request.typeName}, onPath(path, [{kind: "addResource", typeName: request.typeName, fields: this.resourceFieldsIn(path, removed)}]));
        }
        return removed;
    }
}
