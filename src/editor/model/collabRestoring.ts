import {isCollabFieldOperation} from "../project/collabProtocol";
import type {CollabFieldEdit, CollabOperation, CollabPaintTiles} from "../project/collabProtocol";
import type {DiffedOperation} from "./collabSceneDiff";
import {isTileField, splitPaint, TILE_MAP_TYPE_NAME} from "./collabPaints";
import {RESOURCES_RECORD, writeKey, writesOf} from "./collabWrites";
import type {CollabWrite} from "./collabWrites";
import {componentField, EXISTS_FIELD, PARENT_FIELD} from "./writtenFields";

export interface SplitOperations {
    readonly known: readonly DiffedOperation[];
    readonly unknown: readonly DiffedOperation[];
}

const NO_OPERATIONS: readonly CollabOperation[] = [];

function fieldWrites(path: string, {target, typeName, key}: CollabFieldEdit): CollabWrite[] {
    return [{path, record: target, field: componentField(typeName, key)}, {path, record: target, field: typeName}];
}

function decidingWrites(path: string, op: CollabOperation): CollabWrite[] {
    switch (op.kind) {
        case "instantiate":
            return op.recordIds.map(record => ({path, record, field: EXISTS_FIELD}));
        case "reparent":
            return [{path, record: op.target, field: PARENT_FIELD}];
        case "addComponent":
        case "removeComponent":
            return [{path, record: op.target, field: op.typeName}];
        case "setFields":
            return op.edits.flatMap(edit => fieldWrites(path, edit));
        case "setResource":
            return [{path, record: RESOURCES_RECORD, field: componentField(op.typeName, op.key)}, {path, record: RESOURCES_RECORD, field: op.typeName}];
        case "addResource":
            return [{path, record: RESOURCES_RECORD, field: op.typeName}];
        default:
            return writesOf(path, op);
    }
}

function singleEdits(op: CollabOperation): CollabOperation[] {
    return op.kind === "setFields" ? op.edits.map(edit => ({kind: "setFields", edits: [edit]})) : [op];
}

function touchesSameField(edit: CollabOperation, inverse: CollabOperation): boolean {
    if (edit.kind !== "setFields" || inverse.kind !== "setFields") return true;
    return inverse.edits.some(back => edit.edits.some(({target, typeName, key}) => back.target === target && back.typeName === typeName && back.key === key));
}

function singleDiffs({op, inverse}: DiffedOperation): DiffedOperation[] {
    const back = inverse.flatMap(singleEdits);
    return singleEdits(op).map(edit => ({op: edit, inverse: back.filter(candidate => touchesSameField(edit, candidate))}));
}

function writesAnyOf(path: string, op: CollabOperation, keys: ReadonlySet<string>): boolean {
    return decidingWrites(path, op).some(write => keys.has(writeKey(write)));
}

function isReplaced(op: CollabPaintTiles, others: readonly CollabOperation[]): boolean {
    return others.some(other => other.kind === "setFields" && other.edits.some(({target, typeName, key}) => target === op.target && isTileField(typeName, key))
        || (other.kind === "addComponent" || other.kind === "removeComponent") && other.target === op.target && other.typeName === TILE_MAP_TYPE_NAME);
}

export function splitByWritten(path: string, diffed: readonly DiffedOperation[], writtenKeys: ReadonlySet<string>, others: readonly CollabOperation[] = NO_OPERATIONS): SplitOperations {
    const known: DiffedOperation[] = [], unknown: DiffedOperation[] = [];
    for (const single of diffed.flatMap(singleDiffs)) {
        const {op, inverse} = single;
        if (op.kind !== "paintTiles") {
            (writesAnyOf(path, op, writtenKeys) ? known : unknown).push(single);
            continue;
        }
        if (isReplaced(op, others)) {
            known.push(single);
            continue;
        }
        const split = splitPaint(op, inverse, others.flatMap(other => other.kind === "paintTiles" && other.target === op.target ? other.runs : []));
        if (split.known.op.runs.length > 0) known.push(split.known);
        if (split.unknown.op.runs.length > 0 || split.unknown.op.size !== undefined) unknown.push(split.unknown);
    }
    return {known, unknown};
}

export function withoutFieldEditsOf(path: string, diffed: readonly DiffedOperation[], writtenKeys: ReadonlySet<string>): DiffedOperation[] {
    return diffed.filter(({op}) => !isCollabFieldOperation(op) || !writesAnyOf(path, op, writtenKeys));
}

function changeTextsOf(path: string, op: CollabOperation): string[] {
    return op.kind === "instantiate" ? decidingWrites(path, op).map(writeKey) : singleEdits(op).map(edit => JSON.stringify(edit));
}

export function newWritesOf(path: string, op: CollabOperation, restored: readonly DiffedOperation[]): CollabWrite[] {
    const before = new Set(restored.flatMap(diffed => changeTextsOf(path, diffed.op)));
    return singleEdits(op).filter(edit => changeTextsOf(path, edit).some(text => !before.has(text))).flatMap(edit => writesOf(path, edit));
}
