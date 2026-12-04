import type {Entity} from "../../engine/core";
import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {EditorFieldEdit, EditorFieldValue, InstantiateEntitiesRequest, SetParentRequest} from "../editorProtocol";
import type {
    CollabAddComponent,
    CollabDestroy,
    CollabFieldEdit,
    CollabInstantiate,
    CollabOperation,
    CollabRecordId,
    CollabRemoveComponent,
    CollabReparent,
    CollabSetFields,
    CollabTransformValues,
} from "../project/collabProtocol";
import {EditorClientClosedError} from "./editorClient";
import type {CollabRecords} from "./collabRecords";
import {isInlineAssetSummary} from "./fieldValueText";
import {HOLDS_NO_ENTITIES, IS_ENTITY} from "./undoStack";
import type {EditorRequester, EntityValueShape, EntityValueShapes} from "./undoStack";

export interface CollabWorld {
    readonly raw: EditorRequester;
    readonly records: CollabRecords;

    entityShapes(typeName: string): EntityValueShapes;
}

export const InverseCapture = {
    Captured: "captured",
    Skipped: "skipped",
} as const;

export type InverseCapture = typeof InverseCapture[keyof typeof InverseCapture];

export interface AppliedOperation {
    readonly inverse: readonly CollabOperation[];
    readonly droppedEdits: number;
}

export const TRANSFORM_TYPE_NAMES: readonly string[] = ["LocalPosition", "LocalRotation", "LocalScale"];

const NO_INVERSE: readonly CollabOperation[] = [];
const ONE_EDIT = 1;
const APPLIED: AppliedOperation = {inverse: NO_INVERSE, droppedEdits: 0};
const DROPPED: AppliedOperation = {inverse: NO_INVERSE, droppedEdits: ONE_EDIT};

type ReferenceMap = (reference: number) => number | null;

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

export async function transformOf(world: CollabWorld, entity: Entity): Promise<CollabTransformValues> {
    const details = await world.raw.request({op: "getEntity", entity});
    const transform: Record<string, SceneJsonObject | null> = {};
    for (const typeName of TRANSFORM_TYPE_NAMES) {
        const component = details.components.find(candidate => candidate.typeName === typeName);
        transform[typeName] = component === undefined ? null : sendableFields(component.fields);
    }
    return transform;
}

async function applyTransform(world: CollabWorld, entity: Entity, transform: CollabTransformValues): Promise<void> {
    const details = await world.raw.request({op: "getEntity", entity});
    for (const [typeName, values] of Object.entries(transform)) {
        const present = details.components.some(component => component.typeName === typeName);
        if (values === null) {
            if (present) await world.raw.request({op: "removeComponent", entity, typeName});
            continue;
        }
        if (!present) {
            await world.raw.request({op: "addComponent", entity, typeName, values});
            continue;
        }
        const edits: EditorFieldEdit[] = Object.entries(values).map(([key, value]) => ({entity, typeName, key, value}));
        if (edits.length > 0) await world.raw.request({op: "setFields", edits});
    }
}

export async function destroyInverseOf(world: CollabWorld, path: string, entity: Entity): Promise<readonly CollabOperation[]> {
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
    return [restore];
}

export async function reparentInverseOf(world: CollabWorld, path: string, entity: Entity, target: CollabRecordId): Promise<readonly CollabOperation[]> {
    const {records} = world;
    const parent = records.parentOf(entity);
    const restore: CollabReparent = {
        kind: "reparent",
        target,
        parent: parent === null ? null : records.recordIdIn(path, parent),
        after: records.afterOf(entity),
        transform: await transformOf(world, entity),
    };
    return [restore];
}

export function instantiateInverseOf(roots: readonly Entity[], entities: readonly Entity[], recordIds: readonly (CollabRecordId | null)[]): readonly CollabOperation[] {
    return roots.flatMap(root => {
        const recordId = recordIds[entities.indexOf(root)];
        return recordId === null || recordId === undefined ? [] : [{kind: "destroy", target: recordId} satisfies CollabDestroy];
    });
}

async function applySetFields(world: CollabWorld, path: string, op: CollabSetFields): Promise<AppliedOperation> {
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
    try {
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
    return {inverse: NO_INVERSE, droppedEdits: dropped};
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
            return {inverse: capture === InverseCapture.Captured ? [removal] : NO_INVERSE, droppedEdits: 0};
        }
        const edits: EditorFieldEdit[] = Object.entries(values).map(([key, value]) => ({entity, typeName: op.typeName, key, value}));
        if (edits.length > 0) await world.raw.request({op: "setFields", edits});
        if (capture === InverseCapture.Skipped) return APPLIED;
        const before = mappedFieldValues(sendableFields(existing.fields), shapes, toRecordIds(records, path));
        const restored: CollabFieldEdit[] = Object.keys(values).flatMap(key => before[key] === undefined ? [] : [{target: op.target, typeName: op.typeName, key, value: before[key]}]);
        return {inverse: restored.length === 0 ? NO_INVERSE : [{kind: "setFields", edits: restored}], droppedEdits: 0};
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
        return {inverse: [restore], droppedEdits: 0};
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
        return {inverse: capture === InverseCapture.Captured ? instantiateInverseOf(created.roots, created.entities, created.recordIds) : NO_INVERSE, droppedEdits: 0};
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
        await applyTransform(world, entity, op.transform);
        records.invalidate();
        return {inverse, droppedEdits: 0};
    } catch (error) {
        records.invalidate();
        return droppedUnlessClosed(error);
    }
}

export async function applyOperation(world: CollabWorld, path: string, op: CollabOperation, capture: InverseCapture): Promise<AppliedOperation> {
    await world.records.ensure();
    const {records} = world;
    switch (op.kind) {
        case "setFields":
            return await applySetFields(world, path, op);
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
    }
}
