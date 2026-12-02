import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldTypeDescription, EditorFieldValue} from "../../editorProtocol";
import {listLengthOf, NOT_A_LIST} from "../../model/compoundValues";
import {assetText, entityLabel, numberText} from "../../model/fieldValueText";

export const NONE_TEXT = "None";

const SINGLE_ITEM = 1;

export function readOnlyFieldText(field: EditorFieldTypeDescription, value: EditorFieldValue, entityName: (entity: Entity) => string | null | undefined): string {
    switch (field.kind) {
        case "entity":
            return typeof value === "number" ? entityLabel(value as Entity, entityName(value as Entity) ?? null) : NONE_TEXT;
        case "asset":
            return value === null ? NONE_TEXT : assetText(value);
        case "list": {
            const length = listLengthOf(value);
            return length === NOT_A_LIST ? JSON.stringify(value) : `${length} ${length === SINGLE_ITEM ? "item" : "items"}`;
        }
        case "number":
        case "integer":
            return value === null ? NONE_TEXT : numberText(value);
        default:
            return JSON.stringify(value) ?? NONE_TEXT;
    }
}
