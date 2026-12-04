import type {EditorFieldTypeDescription, EditorFieldValue} from "../editorProtocol";
import {listItemAt, sharedListLength, structMemberOf} from "./compoundValues";
import {areEditableInlineValues} from "./fieldValueText";

export const PLAIN_SHAPE = "";
export const MIXED_LENGTH_SHAPE = "?";
export const NULL_STRUCT_SHAPE = "null";
export const INLINE_ASSET_SHAPE_PREFIX = "inline";

const SHAPE_SEPARATOR = ",";
const LENGTH_SEPARATOR = ":";

export function allNull(values: readonly EditorFieldValue[]): boolean {
    return values.length > 0 && values.every(value => value === null);
}

export function listItemValues(values: readonly EditorFieldValue[], index: number): EditorFieldValue[] {
    return values.map(value => listItemAt(value, index));
}

export function structMemberValues(values: readonly EditorFieldValue[], key: string): EditorFieldValue[] {
    return values.map(value => structMemberOf(value, key));
}

export function fieldShapeKey(field: EditorFieldTypeDescription, values: readonly EditorFieldValue[]): string {
    switch (field.kind) {
        case "list": {
            const length = sharedListLength(values);
            if (length === undefined) return MIXED_LENGTH_SHAPE;
            const items = Array.from({length}, (_, index) => fieldShapeKey(field.element, listItemValues(values, index)));
            return `[${length}${LENGTH_SEPARATOR}${items.join(SHAPE_SEPARATOR)}]`;
        }
        case "struct":
            if (allNull(values)) return NULL_STRUCT_SHAPE;
            return `{${field.fields.map(member => fieldShapeKey(member, structMemberValues(values, member.key))).join(SHAPE_SEPARATOR)}}`;
        case "asset": {
            const inline = field.editableStruct;
            return inline !== undefined && areEditableInlineValues(values, inline) ? INLINE_ASSET_SHAPE_PREFIX + fieldShapeKey(inline, values) : PLAIN_SHAPE;
        }
        default:
            return PLAIN_SHAPE;
    }
}
