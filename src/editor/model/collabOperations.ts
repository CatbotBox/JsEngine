import type {Entity} from "../../engine/core";
import {isSceneJsonObject, parseSceneDocument} from "../../engine/scene/sceneDocument";
import type {SceneDocument, SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {EditorFieldEdit, EditorFieldValue, InstantiateEntitiesRequest, SetParentRequest} from "../editorProtocol";
import type {
    CollabAddComponent,
    CollabAddResource,
    CollabDestroy,
    CollabFieldEdit,
    CollabInstantiate,
    CollabMoveToScene,
    CollabOperation,
    CollabPaintTiles,
    CollabRecordId,
    CollabRemoveComponent,
    CollabRemoveResource,
    CollabReparent,
    CollabRevertPrefab,
    CollabSetFields,
    CollabSetResource,
    CollabUpdatePrefab,
} from "../project/collabProtocol";
import {tilesPutBack} from "../../engine/tileMaps/tilePainting";
import type {ReplacedRun} from "../../engine/tileMaps/tilePainting";
import type {TileRectangle} from "../../engine/tileMaps/tileRectangle";
import {isTileField, TILE_FIELDS, TILE_MAP_TYPE_NAME} from "./collabPaints";
import {EditorClientClosedError} from "./editorClient";
import type {CollabRecords} from "./collabRecords";
import {isInlineAssetSummary} from "./fieldValueText";
import {applyTransform, transformOf} from "./entityTransforms";
import {HOLDS_NO_ENTITIES, IS_ENTITY} from "./undoStack";
import type {EditorRequester, EntityValueShape, EntityValueShapes} from "./undoStack";

export interface CollabWorld {
    readonly raw: EditorRequester;
    readonly records: CollabRecords;

    entityShapes(typeName: string): EntityValueShapes;

    resourceShapes(typeName: string): EntityValueShapes;

    readProjectText(path: string): Promise<string>;
}

export interface CollabPathedOperation {
    readonly path: string;
    readonly op: CollabOperation;
}

export const InverseCapture = {
    Captured: "captured",
    Skipped: "skipped",
} as const;

export type InverseCapture = typeof InverseCapture[keyof typeof InverseCapture];

export interface AppliedOperation {
    readonly inverse: readonly CollabPathedOperation[];
    readonly droppedEdits: number;
}

export const NO_INVERSE: readonly CollabPathedOperation[] = [];

const ONE_EDIT = 1;
const FIRST = 0;
const NOT_FOUND = -1;
const APPLIED: AppliedOperation = {inverse: NO_INVERSE, droppedEdits: 0};
const DROPPED: AppliedOperation = {inverse: NO_INVERSE, droppedEdits: ONE_EDIT};
const PARENT_TYPE_NAME = "Parent";
const PARENT_ENTITY_KEY = "entity";

type ReferenceMap = (reference: number) => number | null;

export function onPath(path: string, ops: readonly CollabOperation[]): readonly CollabPathedOperation[] {
    return ops.map(op => ({path, op}));
}

export function rethrowIfClosed(error: unknown): void {
    if (error instanceof EditorClientClosedError) throw error;
}

function droppedUnlessClosed(error: unknown): AppliedOperation {
    rethrowIfClosed(error);
    return DROPPED;
}

export function mappedEntityRefs(value: SceneJsonValue, shape: EntityValueShape, map: ReferenceMap): SceneJsonValue {
    if (typeof shape === "boolean") return shape === IS_ENTITY && typeof value === "number" ? map(value) : value;
    if ("element" in shape) return Array.isArray(value) ? value.map(item => mappedEntityRefs(item, shape.element, map)) : value;
    if (!isSceneJsonObject(value)) return value;
    const mapped: SceneJsonObject = {...value};
    for (const [key, memberShape] of shape.members) {
        const member = value[key];
        if (member !== undefined) mapped[key] = mappedEntityRefs(member, memberShape, map);
    }
    return mapped;
}

export function mappedFieldValues(values: SceneJsonObject, shapes: EntityValueShapes, map: ReferenceMap): SceneJsonObject {
    const mapped: SceneJsonObject = {};
    for (const [key, value] of Object.entries(values)) mapped[key] = mappedEntityRefs(value, shapes.get(key) ?? HOLDS_NO_ENTITIES, map);
    return mapped;
}

export function sendableFields(fields: {readonly [key: string]: EditorFieldValue}): SceneJsonObject {
    const values: SceneJsonObject = {};
    for (const [key, value] of Object.entries(fields)) if (!isInlineAssetSummary(value)) values[key] = value as SceneJsonValue;
    return values;
}

export function toRecordIds(records: CollabRecords, path: string): ReferenceMap {
    return reference => records.recordIdIn(path, reference as Entity);
}

function toHandles(records: CollabRecords, path: string): ReferenceMap {
    return recordId => records.entityOf(path, recordId) ?? null;
}

function parentIdOf(record: SceneDocument["entities"][number]): number | undefined {
    const parent = record.components[PARENT_TYPE_NAME]?.[PARENT_ENTITY_KEY];
    return typeof parent === "number" ? parent : undefined;
}

export function documentRootIndex(document: SceneDocument): number {
    const ids = new Set(document.entities.map(record => record.id));
    const index = document.entities.findIndex(record => {
        const parent = parentIdOf(record);
        return parent === undefined || !ids.has(parent);
    });
    return index === NOT_FOUND ? FIRST : index;
}

export async function destroyInverseOf(world: CollabWorld, path: string, entity: Entity): Promise<readonly CollabPathedOperation[]> {
    const {records} = world;
    const serialized = await world.raw.request({op: "serializeEntities", entities: [entity]});
    const recordIds = serialized.recordIds.filter((recordId): recordId is CollabRecordId => recordId !== null);
    if (recordIds.length !== serialized.recordIds.length) return NO_INVERSE;
    const parent = records.parentOf(entity);
    const restore: CollabInstantiate = {
        kind: "instantiate",
        documentText: serialized.documentText,
        recordIds,
        parent: parent === null ? null : records.recordIdIn(path, parent),
        after: records.afterOf(entity),
        prefabSourcePath: null,
    };
    return onPath(path, [restore]);
}

export async function reparentInverseOf(world: CollabWorld, path: string, entity: Entity, target: CollabRecordId): Promise<readonly CollabPathedOperation[]> {
    const {records} = world;
    const parent = records.parentOf(entity);
    const restore: CollabReparent = {
        kind: "reparent",
        target,
        parent: parent === null ? null : records.recordIdIn(path, parent),
        after: records.afterOf(entity),
        transform: await transformOf(world.raw, entity),
    };
    return onPath(path, [restore]);
}

export async function moveBackOf(world: CollabWorld, path: string, entity: Entity, movedTo: string, movedIds: readonly CollabRecordId[]): Promise<readonly CollabPathedOperation[]> {
    const {records} = world;
    const serialized = await world.raw.request({op: "serializeEntities", entities: [entity]});
    const recordIds = serialized.recordIds.filter((recordId): recordId is CollabRecordId => recordId !== null);
    if (recordIds.length !== serialized.recordIds.length || movedIds.length !== recordIds.length) return NO_INVERSE;
    const parent = records.parentOf(entity);
    const back: CollabMoveToScene = {
        kind: "moveToScene",
        target: movedIds[documentRootIndex(parseSceneDocument(serialized.documentText))],
        scene: path,
        parent: parent === null ? null : records.recordIdIn(path, parent),
        after: records.afterOf(entity),
        recordIds,
        transform: await transformOf(world.raw, entity),
    };
    return [{path: movedTo, op: back}];
}

export function instantiateInverseOf(path: string, roots: readonly Entity[], entities: readonly Entity[], recordIds: readonly (CollabRecordId | null)[]): readonly CollabPathedOperation[] {
    return onPath(path, roots.flatMap(root => {
        const recordId = recordIds[entities.indexOf(root)];
        return recordId === null || recordId === undefined ? [] : [{kind: "destroy", target: recordId} satisfies CollabDestroy];
    }));
}

export function paintInverseOf(path: string, target: CollabRecordId, {replaced, sizeBefore}: {readonly replaced: readonly ReplacedRun[], readonly sizeBefore?: TileRectangle}): readonly CollabPathedOperation[] {
    const size = sizeBefore === undefined ? {} : {size: sizeBefore};
    return replaced.length === 0 && sizeBefore === undefined ? NO_INVERSE : onPath(path, [{kind: "paintTiles", target, runs: tilesPutBack(replaced), ...size}]);
}

async function applyPaintTiles(world: CollabWorld, path: string, {target, runs, size}: CollabPaintTiles, capture: InverseCapture): Promise<AppliedOperation> {
    const entity = world.records.entityOf(path, target);
    if (entity === undefined) return DROPPED;
    try {
        const painted = await world.raw.request({op: "paintTiles", entity, runs, ...size === undefined ? {} : {size}});
        return capture === InverseCapture.Captured ? {inverse: paintInverseOf(path, target, painted), droppedEdits: 0} : APPLIED;
    } catch (error) {
        return droppedUnlessClosed(error);
    }
}

export async function tileFieldsInverseOf(world: CollabWorld, path: string, edits: readonly EditorFieldEdit[]): Promise<readonly CollabPathedOperation[]> {
    const restored: CollabFieldEdit[] = [];
    for (const entity of new Set(edits.flatMap(({entity, typeName, key}) => isTileField(typeName, key) ? [entity] : []))) {
        const target = world.records.recordIdIn(path, entity);
        if (target === null) continue;
        for (const key of TILE_FIELDS) restored.push({target, typeName: TILE_MAP_TYPE_NAME, key, value: (await world.raw.request({op: "getField", entity, typeName: TILE_MAP_TYPE_NAME, key})).value});
    }
    return restored.length === 0 ? NO_INVERSE : onPath(path, [{kind: "setFields", edits: restored}]);
}

async function applySetFields(world: CollabWorld, path: string, op: CollabSetFields, capture: InverseCapture): Promise<AppliedOperation> {
    const {records} = world;
    const edits: EditorFieldEdit[] = [];
    let dropped = 0;
    for (const edit of op.edits) {
        const entity = records.entityOf(path, edit.target);
        if (entity === undefined) {
            dropped++;
            continue;
        }
        const shape = world.entityShapes(edit.typeName).get(edit.key) ?? HOLDS_NO_ENTITIES;
        edits.push({entity, typeName: edit.typeName, key: edit.key, value: mappedEntityRefs(edit.value, shape, toHandles(records, path))});
    }
    if (edits.length === 0) return {inverse: NO_INVERSE, droppedEdits: dropped};
    let inverse = NO_INVERSE;
    try {
        if (capture === InverseCapture.Captured) inverse = await tileFieldsInverseOf(world, path, edits);
        await world.raw.request({op: "setFields", edits});
    } catch (error) {
        rethrowIfClosed(error);
        for (const edit of edits) {
            try {
                await world.raw.request({op: "setFields", edits: [edit]});
            } catch (single) {
                rethrowIfClosed(single);
                dropped++;
            }
        }
    }
    return {inverse, droppedEdits: dropped};
}

async function applyRequest(work: () => Promise<unknown>): Promise<AppliedOperation> {
    try {
        await work();
        return APPLIED;
    } catch (error) {
        return droppedUnlessClosed(error);
    }
}

async function applyAddComponent(world: CollabWorld, path: string, op: CollabAddComponent, capture: InverseCapture): Promise<AppliedOperation> {
    const {records} = world;
    const entity = records.entityOf(path, op.target);
    if (entity === undefined) return DROPPED;
    const shapes = world.entityShapes(op.typeName);
    const values = mappedFieldValues(op.values, shapes, toHandles(records, path));
    try {
        const details = await world.raw.request({op: "getEntity", entity});
        const existing = details.components.find(component => component.typeName === op.typeName);
        if (existing === undefined) {
            await world.raw.request({op: "addComponent", entity, typeName: op.typeName, values});
            const removal: CollabRemoveComponent = {kind: "removeComponent", target: op.target, typeName: op.typeName};
            return {inverse: capture === InverseCapture.Captured ? onPath(path, [removal]) : NO_INVERSE, droppedEdits: 0};
        }
        const edits: EditorFieldEdit[] = Object.entries(values).map(([key, value]) => ({entity, typeName: op.typeName, key, value}));
        if (edits.length > 0) await world.raw.request({op: "setFields", edits});
        if (capture === InverseCapture.Skipped) return APPLIED;
        const before = mappedFieldValues(sendableFields(existing.fields), shapes, toRecordIds(records, path));
        const restored: CollabFieldEdit[] = Object.keys(values).flatMap(key => before[key] === undefined ? [] : [{target: op.target, typeName: op.typeName, key, value: before[key]}]);
        return {inverse: restored.length === 0 ? NO_INVERSE : onPath(path, [{kind: "setFields", edits: restored}]), droppedEdits: 0};
    } catch (error) {
        return droppedUnlessClosed(error);
    }
}

async function applyRemoveComponent(world: CollabWorld, path: string, op: CollabRemoveComponent, capture: InverseCapture): Promise<AppliedOperation> {
    const {records} = world;
    const entity = records.entityOf(path, op.target);
    if (entity === undefined) return DROPPED;
    try {
        const details = await world.raw.request({op: "getEntity", entity});
        const component = details.components.find(candidate => candidate.typeName === op.typeName);
        if (component === undefined) return DROPPED;
        await world.raw.request({op: "removeComponent", entity, typeName: op.typeName});
        if (capture === InverseCapture.Skipped) return APPLIED;
        const values = mappedFieldValues(sendableFields(component.fields), world.entityShapes(op.typeName), toRecordIds(records, path));
        const restore: CollabAddComponent = {kind: "addComponent", target: op.target, typeName: op.typeName, values};
        return {inverse: onPath(path, [restore]), droppedEdits: 0};
    } catch (error) {
        return droppedUnlessClosed(error);
    }
}

async function applyInstantiate(world: CollabWorld, path: string, op: CollabInstantiate, capture: InverseCapture): Promise<AppliedOperation> {
    const {records} = world;
    if (op.recordIds.some(recordId => records.entityOf(path, recordId) !== undefined)) return APPLIED;
    const parent = op.parent === null ? null : records.entityOf(path, op.parent);
    const sceneId = records.sceneIdOf(path);
    if (parent === undefined || sceneId === undefined) return DROPPED;
    const siblingIndex = records.siblingIndexFor(path, parent, op.after, undefined);
    const request: InstantiateEntitiesRequest = {
        op: "instantiateEntities",
        documentText: op.documentText,
        parent,
        recordIds: op.recordIds,
        ...(siblingIndex === undefined ? {} : {siblingIndex}),
        ...(op.prefabSourcePath === null ? {} : {prefabSourcePath: op.prefabSourcePath}),
        ...(parent === null ? {scene: {id: sceneId, path}} : {}),
    };
    try {
        const created = await world.raw.request(request);
        records.invalidate();
        return {inverse: capture === InverseCapture.Captured ? instantiateInverseOf(path, created.roots, created.entities, created.recordIds) : NO_INVERSE, droppedEdits: 0};
    } catch (error) {
        records.invalidate();
        return droppedUnlessClosed(error);
    }
}

async function applyDestroy(world: CollabWorld, path: string, op: CollabDestroy, capture: InverseCapture): Promise<AppliedOperation> {
    const {records} = world;
    const entity = records.entityOf(path, op.target);
    if (entity === undefined) return DROPPED;
    try {
        const inverse = capture === InverseCapture.Captured ? await destroyInverseOf(world, path, entity) : NO_INVERSE;
        await world.raw.request({op: "destroyEntity", entity});
        records.invalidate();
        return {inverse, droppedEdits: 0};
    } catch (error) {
        records.invalidate();
        return droppedUnlessClosed(error);
    }
}

async function applyReparent(world: CollabWorld, path: string, op: CollabReparent, capture: InverseCapture): Promise<AppliedOperation> {
    const {records} = world;
    const entity = records.entityOf(path, op.target);
    const parent = op.parent === null ? null : records.entityOf(path, op.parent);
    if (entity === undefined || parent === undefined) return DROPPED;
    try {
        const inverse = capture === InverseCapture.Captured ? await reparentInverseOf(world, path, entity, op.target) : NO_INVERSE;
        const siblingIndex = records.siblingIndexFor(path, parent, op.after, entity);
        const request: SetParentRequest = siblingIndex === undefined ? {op: "setParent", entity, parent} : {op: "setParent", entity, parent, siblingIndex};
        await world.raw.request(request);
        await applyTransform(world.raw, entity, op.transform);
        records.invalidate();
        return {inverse, droppedEdits: 0};
    } catch (error) {
        records.invalidate();
        return droppedUnlessClosed(error);
    }
}

async function applyMoveToScene(world: CollabWorld, path: string, op: CollabMoveToScene, capture: InverseCapture): Promise<AppliedOperation> {
    const {records} = world;
    const entity = records.entityOf(path, op.target);
    if (entity === undefined) return DROPPED;
    const sceneId = records.sceneIdOf(op.scene);
    const parent = op.parent === null ? null : records.entityOf(op.scene, op.parent);
    const idsFree = op.recordIds.every(recordId => records.entityOf(op.scene, recordId) === undefined);
    if (sceneId === undefined || parent === undefined || !idsFree || records.subtreeSize(entity) !== op.recordIds.length) {
        return await applyDestroy(world, path, {kind: "destroy", target: op.target}, capture);
    }
    try {
        const inverse = capture === InverseCapture.Captured ? await moveBackOf(world, path, entity, op.scene, op.recordIds) : NO_INVERSE;
        const siblingIndex = records.siblingIndexFor(op.scene, parent, op.after, entity);
        const placed: SetParentRequest = parent === null ? {op: "setParent", entity, parent, scene: {id: sceneId, path: op.scene}} : {op: "setParent", entity, parent};
        await world.raw.request(siblingIndex === undefined ? placed : {...placed, siblingIndex});
        await world.raw.request({op: "renumberSubtree", entity, recordIds: op.recordIds});
        await applyTransform(world.raw, entity, op.transform);
        records.invalidate();
        return {inverse, droppedEdits: 0};
    } catch (error) {
        records.invalidate();
        return droppedUnlessClosed(error);
    }
}

async function applySetResource(world: CollabWorld, path: string, op: CollabSetResource): Promise<AppliedOperation> {
    const shape = world.resourceShapes(op.typeName).get(op.key) ?? HOLDS_NO_ENTITIES;
    const value = mappedEntityRefs(op.value, shape, toHandles(world.records, path));
    return await applyRequest(() => world.raw.request({op: "setResourceField", typeName: op.typeName, key: op.key, value}));
}

async function applyAddResource(world: CollabWorld, path: string, op: CollabAddResource, capture: InverseCapture): Promise<AppliedOperation> {
    const fields = mappedFieldValues(op.fields, world.resourceShapes(op.typeName), toHandles(world.records, path));
    try {
        await world.raw.request({op: "addResource", typeName: op.typeName, fields});
        const removal: CollabRemoveResource = {kind: "removeResource", typeName: op.typeName};
        return {inverse: capture === InverseCapture.Captured ? onPath(path, [removal]) : NO_INVERSE, droppedEdits: 0};
    } catch (error) {
        return droppedUnlessClosed(error);
    }
}

async function applyRemoveResource(world: CollabWorld, path: string, op: CollabRemoveResource, capture: InverseCapture): Promise<AppliedOperation> {
    try {
        const removed = await world.raw.request({op: "removeResource", typeName: op.typeName});
        if (capture === InverseCapture.Skipped) return APPLIED;
        const fields = mappedFieldValues(sendableFields(removed.fields), world.resourceShapes(op.typeName), toRecordIds(world.records, path));
        const restore: CollabAddResource = {kind: "addResource", typeName: op.typeName, fields};
        return {inverse: onPath(path, [restore]), droppedEdits: 0};
    } catch (error) {
        return droppedUnlessClosed(error);
    }
}

async function applyUpdatePrefab(world: CollabWorld, path: string, op: CollabUpdatePrefab): Promise<AppliedOperation> {
    const sceneId = world.records.sceneIdOf(path);
    if (sceneId === undefined) return DROPPED;
    try {
        await world.raw.request({op: "updatePrefabInstances", sourcePath: op.sourcePath, documentText: op.documentText, scenes: [{sceneId, recordIds: op.recordIds}]});
        world.records.invalidate();
        return APPLIED;
    } catch (error) {
        world.records.invalidate();
        return droppedUnlessClosed(error);
    }
}

async function applyRevertPrefab(world: CollabWorld, path: string, op: CollabRevertPrefab): Promise<AppliedOperation> {
    const entity = world.records.entityOf(path, op.target);
    if (entity === undefined) return DROPPED;
    try {
        const paths = op.paths === null ? {} : {paths: op.paths};
        await world.raw.request({op: "revertPrefabInstance", entity, ...paths, recordIds: op.recordIds, documentText: op.documentText});
        world.records.invalidate();
        return APPLIED;
    } catch (error) {
        world.records.invalidate();
        return droppedUnlessClosed(error);
    }
}

export async function applyOperation(world: CollabWorld, path: string, op: CollabOperation, capture: InverseCapture): Promise<AppliedOperation> {
    await world.records.ensure();
    const {records} = world;
    switch (op.kind) {
        case "setFields":
            return await applySetFields(world, path, op, capture);
        case "paintTiles":
            return await applyPaintTiles(world, path, op, capture);
        case "rename": {
            const entity = records.entityOf(path, op.target);
            return entity === undefined ? DROPPED : await applyRequest(() => world.raw.request({op: "renameEntity", entity, name: op.name}));
        }
        case "setEnabled": {
            const entity = records.entityOf(path, op.target);
            return entity === undefined ? DROPPED : await applyRequest(() => world.raw.request({op: "setEnabled", entity, enabled: op.enabled}));
        }
        case "addComponent":
            return await applyAddComponent(world, path, op, capture);
        case "removeComponent":
            return await applyRemoveComponent(world, path, op, capture);
        case "instantiate":
            return await applyInstantiate(world, path, op, capture);
        case "destroy":
            return await applyDestroy(world, path, op, capture);
        case "reparent":
            return await applyReparent(world, path, op, capture);
        case "moveToScene":
            return await applyMoveToScene(world, path, op, capture);
        case "setResource":
            return await applySetResource(world, path, op);
        case "addResource":
            return await applyAddResource(world, path, op, capture);
        case "removeResource":
            return await applyRemoveResource(world, path, op, capture);
        case "updatePrefab":
            return await applyUpdatePrefab(world, path, op);
        case "revertPrefab":
            return await applyRevertPrefab(world, path, op);
    }
}
