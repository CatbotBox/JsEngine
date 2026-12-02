import type {Entity} from "../../engine/core";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldTypeDescription, EditorFieldValue} from "../editorProtocol";
import type {EditorWorkspace} from "./editorWorkspace";
import type {FieldValueCommit} from "./fieldValueEdits";
import {entityValueShapeOf} from "./undoStack";
import type {FieldChange} from "./undoStack";

export function fieldEditLabel(typeName: string, key: string): string {
    return `Edit ${typeName}.${key}`;
}

export function fieldChangesOf(entities: readonly Entity[], typeName: string, key: string, field: EditorFieldTypeDescription, before: readonly EditorFieldValue[], after: readonly SceneJsonValue[]): FieldChange[] {
    const entityShape = entityValueShapeOf(field);
    return entities.map((entity, index) => ({entity, typeName, key, before: before[index] as SceneJsonValue, after: after[index], entityShape}));
}

export function workspaceFieldCommit(workspace: Pick<EditorWorkspace, "setFields">, entities: readonly Entity[], typeName: string, key: string, field: EditorFieldTypeDescription): FieldValueCommit {
    return async (before, after, coalesceKey) => {
        const changes = fieldChangesOf(entities, typeName, key, field, before, after);
        const result = await workspace.setFields(changes, fieldEditLabel(typeName, key), coalesceKey);
        return result?.values;
    };
}
