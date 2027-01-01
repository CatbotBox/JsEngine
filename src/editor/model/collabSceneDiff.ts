import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText, sceneJsonEquals} from "../../engine/scene/sceneDocument";
import type {SceneDocument, SceneEntityRecord, SceneFieldValues} from "../../engine/scene/sceneDocument";
import type {CollabFieldEdit, CollabOperation, CollabRecordId, CollabTransformValues} from "../project/collabProtocol";
import {paintDiffOf, TILE_FIELDS, TILE_MAP_TYPE_NAME} from "./collabPaints";
import {TRANSFORM_TYPE_NAMES} from "./entityTransforms";

export interface DiffedOperation {
    readonly op: CollabOperation;
    readonly inverse: readonly CollabOperation[];
}

interface DocumentTree {
    readonly byId: ReadonlyMap<CollabRecordId, SceneEntityRecord>;
    readonly parentOf: ReadonlyMap<CollabRecordId, CollabRecordId | null>;
    readonly childrenOf: ReadonlyMap<CollabRecordId | null, readonly CollabRecordId[]>;
    readonly documentOrder: readonly CollabRecordId[];
}

const PARENT_TYPE_NAME = "Parent";
const PARENT_ENTITY_KEY = "entity";
const UNORDERED_SIBLING = Number.POSITIVE_INFINITY;
const NO_IDS: readonly CollabRecordId[] = [];

function parentIdOf(record: SceneEntityRecord): CollabRecordId | undefined {
    const parent = record.components[PARENT_TYPE_NAME]?.[PARENT_ENTITY_KEY];
    return typeof parent === "number" ? parent : undefined;
}

function treeOf(document: SceneDocument): DocumentTree {
    const byId = new Map(document.entities.map(record => [record.id, record]));
    const indexOf = new Map(document.entities.map((record, index) => [record.id, index]));
    const parentOf = new Map<CollabRecordId, CollabRecordId | null>();
    const childrenOf = new Map<CollabRecordId | null, CollabRecordId[]>();
    for (const record of document.entities) {
        const declared = parentIdOf(record);
        const parent = declared !== undefined && byId.has(declared) ? declared : null;
        parentOf.set(record.id, parent);
        let siblings = childrenOf.get(parent);
        if (siblings === undefined) childrenOf.set(parent, siblings = []);
        siblings.push(record.id);
    }
    const rank = (id: CollabRecordId) => byId.get(id)?.siblingIndex ?? UNORDERED_SIBLING;
    for (const siblings of childrenOf.values()) siblings.sort((a, b) => (rank(a) - rank(b)) || (indexOf.get(a)! - indexOf.get(b)!));
    return {byId, parentOf, childrenOf, documentOrder: document.entities.map(record => record.id)};
}

function parentIn(tree: DocumentTree, id: CollabRecordId): CollabRecordId | null {
    return tree.parentOf.get(id) ?? null;
}

function previousSiblingIn(tree: DocumentTree, id: CollabRecordId): CollabRecordId | null {
    const siblings = tree.childrenOf.get(parentIn(tree, id)) ?? NO_IDS;
    const index = siblings.indexOf(id);
    return index <= 0 ? null : siblings[index - 1];
}

function hierarchyOrder(tree: DocumentTree): CollabRecordId[] {
    const ordered: CollabRecordId[] = [];
    const queue = [...tree.childrenOf.get(null) ?? NO_IDS];
    for (let index = 0; index < queue.length; index++) {
        ordered.push(queue[index]);
        queue.push(...tree.childrenOf.get(queue[index]) ?? NO_IDS);
    }
    return ordered;
}

function subtreeWithin(tree: DocumentTree, root: CollabRecordId, included: (id: CollabRecordId) => boolean): CollabRecordId[] {
    const members = new Set<CollabRecordId>([root]);
    const queue = [root];
    for (let index = 0; index < queue.length; index++) {
        for (const child of tree.childrenOf.get(queue[index]) ?? NO_IDS) {
            if (!included(child) || members.has(child)) continue;
            members.add(child);
            queue.push(child);
        }
    }
    return tree.documentOrder.filter(id => members.has(id));
}

function withoutPlacement(record: SceneEntityRecord): SceneEntityRecord {
    const components = {...record.components};
    delete components[PARENT_TYPE_NAME];
    return {id: record.id, name: record.name, enabled: record.enabled, components};
}

function subtreeDocumentText(tree: DocumentTree, root: CollabRecordId, ids: readonly CollabRecordId[]): string {
    const entities = ids.map(id => id === root ? withoutPlacement(tree.byId.get(id)!) : tree.byId.get(id)!);
    return sceneDocumentText({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities});
}

function transformOf(record: SceneEntityRecord): CollabTransformValues {
    const transform: Record<string, SceneFieldValues | null> = {};
    for (const typeName of TRANSFORM_TYPE_NAMES) transform[typeName] = record.components[typeName] ?? null;
    return transform;
}

function placementChanged(before: DocumentTree, after: DocumentTree, id: CollabRecordId): boolean {
    return parentIn(before, id) !== parentIn(after, id) || previousSiblingIn(before, id) !== previousSiblingIn(after, id);
}

function fieldEdits(target: CollabRecordId, typeName: string, from: SceneFieldValues, to: SceneFieldValues): CollabFieldEdit[] {
    return Object.entries(to).flatMap(([key, value]) => {
        const previous = from[key];
        return previous !== undefined && sceneJsonEquals(previous, value) ? [] : [{target, typeName, key, value}];
    });
}

function withoutTiles(values: SceneFieldValues): SceneFieldValues {
    const others = {...values};
    for (const key of TILE_FIELDS) delete others[key];
    return others;
}

function propertyEdits(id: CollabRecordId, base: SceneEntityRecord, current: SceneEntityRecord): DiffedOperation[] {
    const edits: DiffedOperation[] = [];
    if (base.name !== current.name) edits.push({op: {kind: "rename", target: id, name: current.name}, inverse: [{kind: "rename", target: id, name: base.name}]});
    if (base.enabled !== current.enabled) edits.push({op: {kind: "setEnabled", target: id, enabled: current.enabled}, inverse: [{kind: "setEnabled", target: id, enabled: base.enabled}]});
    for (const [typeName, values] of Object.entries(current.components)) {
        if (typeName === PARENT_TYPE_NAME) continue;
        const previous = base.components[typeName];
        if (previous === undefined) {
            edits.push({op: {kind: "addComponent", target: id, typeName, values}, inverse: [{kind: "removeComponent", target: id, typeName}]});
            continue;
        }
        const paintOrNone = typeName === TILE_MAP_TYPE_NAME && fieldEdits(id, typeName, previous, values).some(({key}) => TILE_FIELDS.some(field => field === key)) ? paintDiffOf(id, previous, values) : undefined;
        if (paintOrNone !== undefined) edits.push(paintOrNone);
        const from = paintOrNone === undefined ? previous : withoutTiles(previous), to = paintOrNone === undefined ? values : withoutTiles(values);
        const forward = fieldEdits(id, typeName, from, to);
        if (forward.length === 0) continue;
        const backward = fieldEdits(id, typeName, to, from).filter(edit => forward.some(changed => changed.key === edit.key));
        edits.push({op: {kind: "setFields", edits: forward}, inverse: backward.length === 0 ? [] : [{kind: "setFields", edits: backward}]});
    }
    for (const [typeName, values] of Object.entries(base.components)) {
        if (typeName === PARENT_TYPE_NAME || current.components[typeName] !== undefined) continue;
        edits.push({op: {kind: "removeComponent", target: id, typeName}, inverse: [{kind: "addComponent", target: id, typeName, values}]});
    }
    return edits;
}

function resourceEdits(base: SceneDocument, current: SceneDocument): DiffedOperation[] {
    const before = base.resources ?? {};
    const after = current.resources ?? {};
    const edits: DiffedOperation[] = [];
    for (const [typeName, fields] of Object.entries(after)) {
        const previous = before[typeName];
        if (previous === undefined) {
            edits.push({op: {kind: "addResource", typeName, fields}, inverse: [{kind: "removeResource", typeName}]});
            continue;
        }
        for (const [key, value] of Object.entries(fields)) {
            const old = previous[key];
            if (old !== undefined && sceneJsonEquals(old, value)) continue;
            edits.push({op: {kind: "setResource", typeName, key, value}, inverse: old === undefined ? [] : [{kind: "setResource", typeName, key, value: old}]});
        }
    }
    for (const [typeName, fields] of Object.entries(before)) {
        if (after[typeName] === undefined) edits.push({op: {kind: "removeResource", typeName}, inverse: [{kind: "addResource", typeName, fields}]});
    }
    return edits;
}

export function sceneDiffOperations(base: SceneDocument, current: SceneDocument): DiffedOperation[] {
    const before = treeOf(base);
    const after = treeOf(current);
    const created = (id: CollabRecordId) => !before.byId.has(id);
    const destroyed = (id: CollabRecordId) => !after.byId.has(id);
    const operations: DiffedOperation[] = [];
    const topmostCreated = after.documentOrder.filter(id => created(id) && !(parentIn(after, id) !== null && created(parentIn(after, id)!)));
    for (const id of topmostCreated) {
        const ids = subtreeWithin(after, id, created);
        const parent = parentIn(after, id);
        const previous = previousSiblingIn(after, id);
        operations.push({
            op: {kind: "instantiate", documentText: subtreeDocumentText(after, id, ids), recordIds: ids, parent, after: previous !== null && created(previous) ? null : previous, prefabSourcePath: null},
            inverse: [{kind: "destroy", target: id}],
        });
    }
    const placedCreated = new Set(topmostCreated);
    for (const id of hierarchyOrder(after)) {
        const surviving = !created(id);
        if (!(surviving ? placementChanged(before, after, id) : placedCreated.has(id))) continue;
        const record = after.byId.get(id)!;
        const back = before.byId.get(id);
        operations.push({
            op: {kind: "reparent", target: id, parent: parentIn(after, id), after: previousSiblingIn(after, id), transform: transformOf(record)},
            inverse: back === undefined ? [] : [{kind: "reparent", target: id, parent: parentIn(before, id), after: previousSiblingIn(before, id), transform: transformOf(back)}],
        });
    }
    for (const id of before.documentOrder) {
        if (!destroyed(id)) continue;
        const parent = parentIn(before, id);
        if (parent !== null && destroyed(parent)) continue;
        const ids = subtreeWithin(before, id, destroyed);
        operations.push({
            op: {kind: "destroy", target: id},
            inverse: [{kind: "instantiate", documentText: subtreeDocumentText(before, id, ids), recordIds: ids, parent, after: previousSiblingIn(before, id), prefabSourcePath: null}],
        });
    }
    for (const id of after.documentOrder) {
        const base = before.byId.get(id);
        if (base !== undefined) operations.push(...propertyEdits(id, base, after.byId.get(id)!));
    }
    operations.push(...resourceEdits(base, current));
    return operations;
}
