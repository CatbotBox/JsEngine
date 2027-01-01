import type {CollabOperation, CollabRecordId, CollabTransformValues} from "../project/collabProtocol";
import {PAINTED_FIELDS} from "./collabPaints";
import {CHILDREN_FIELD, componentField, ENABLED_FIELD, EXISTS_FIELD, NAME_FIELD, PARENT_FIELD} from "./writtenFields";

export interface CollabWrite {
    readonly path: string;
    readonly record: CollabRecordId;
    readonly field: string;
}

export const RESOURCES_RECORD = 0;

const FIRST = 0;

export function recordKey(path: string, record: CollabRecordId): string {
    return JSON.stringify([path, record]);
}

export function writeKey(write: CollabWrite): string {
    return JSON.stringify([write.path, write.record, write.field]);
}

function transformWrites(path: string, record: CollabRecordId, transform: CollabTransformValues): CollabWrite[] {
    return Object.entries(transform).flatMap(([typeName, values]) => values === null
        ? [{path, record, field: typeName}]
        : Object.keys(values).map(key => ({path, record, field: componentField(typeName, key)})));
}

function childrenWrite(path: string, parent: CollabRecordId | null): CollabWrite[] {
    return parent === null ? [] : [{path, record: parent, field: CHILDREN_FIELD}];
}

export function writesOf(path: string, op: CollabOperation): CollabWrite[] {
    switch (op.kind) {
        case "setFields":
            return op.edits.map(edit => ({path, record: edit.target, field: componentField(edit.typeName, edit.key)}));
        case "paintTiles":
            return PAINTED_FIELDS.map(field => ({path, record: op.target, field}));
        case "rename":
            return [{path, record: op.target, field: NAME_FIELD}];
        case "setEnabled":
            return [{path, record: op.target, field: ENABLED_FIELD}];
        case "addComponent":
            return [{path, record: op.target, field: op.typeName}, ...Object.keys(op.values).map(key => ({path, record: op.target, field: componentField(op.typeName, key)}))];
        case "removeComponent":
            return [{path, record: op.target, field: op.typeName}];
        case "instantiate": {
            const root = op.recordIds[FIRST];
            const placed = root === undefined ? [] : [{path, record: root, field: PARENT_FIELD}];
            return [...op.recordIds.map(record => ({path, record, field: EXISTS_FIELD})), ...placed, ...childrenWrite(path, op.parent)];
        }
        case "destroy":
            return [{path, record: op.target, field: EXISTS_FIELD}];
        case "reparent":
            return [{path, record: op.target, field: PARENT_FIELD}, ...transformWrites(path, op.target, op.transform), ...childrenWrite(path, op.parent)];
        case "moveToScene":
            return [
                {path, record: op.target, field: PARENT_FIELD},
                {path, record: op.target, field: EXISTS_FIELD},
                ...op.recordIds.map(record => ({path: op.scene, record, field: EXISTS_FIELD})),
                ...op.recordIds.map(record => ({path: op.scene, record, field: PARENT_FIELD})),
                ...childrenWrite(op.scene, op.parent),
            ];
        case "setResource":
            return [{path, record: RESOURCES_RECORD, field: componentField(op.typeName, op.key)}];
        case "addResource":
            return [{path, record: RESOURCES_RECORD, field: op.typeName}, ...Object.keys(op.fields).map(key => ({path, record: RESOURCES_RECORD, field: componentField(op.typeName, key)}))];
        case "removeResource":
            return [{path, record: RESOURCES_RECORD, field: op.typeName}];
        case "updatePrefab":
            return [];
        case "revertPrefab":
            return [{path, record: op.target, field: CHILDREN_FIELD}];
    }
}

export function writtenKeysOf(ops: readonly {readonly path: string, readonly op: CollabOperation}[]): Set<string> {
    const keys = new Set<string>();
    for (const {path, op} of ops) for (const write of writesOf(path, op)) keys.add(writeKey(write));
    return keys;
}

function written(path: string, op: CollabOperation, keys: ReadonlySet<string>): boolean {
    return writesOf(path, op).some(write => keys.has(writeKey(write)));
}

export function withoutWrittenFields(path: string, op: CollabOperation, keys: ReadonlySet<string>): CollabOperation | undefined {
    switch (op.kind) {
        case "setFields":
            return {kind: "setFields", edits: op.edits.filter(edit => !keys.has(writeKey({path, record: edit.target, field: componentField(edit.typeName, edit.key)})))};
        case "rename":
        case "setEnabled":
        case "setResource":
            return written(path, op, keys) ? undefined : op;
        default:
            return op;
    }
}
