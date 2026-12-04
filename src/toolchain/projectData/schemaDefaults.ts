import {createStructValue, encodeFieldValue} from "../../engine/scene";
import type {ComponentSchemaRegistry, FieldEncodeContext, FieldSchema, FieldType, SceneJsonObject, SceneJsonValue, StructFieldType} from "../../engine/scene";

export interface FieldHolder {
    readonly name: string;
    readonly fields: readonly FieldSchema[];

    create(): object;
}

const UNENCODABLE_DEFAULT: SceneJsonValue = null;

function ignore(): void {
}

function defaultsEncoding(registry: ComponentSchemaRegistry): FieldEncodeContext {
    return {sceneIdOf: () => undefined, reportDanglingEntity: ignore, reportUnsavedAsset: ignore, fieldTypes: registry};
}

function encodedOrNull(registry: ComponentSchemaRegistry, type: FieldType, valueOf: () => unknown, path: string): SceneJsonValue {
    try {
        return encodeFieldValue(type, valueOf(), defaultsEncoding(registry), path);
    } catch {
        return UNENCODABLE_DEFAULT;
    }
}

export function encodedFieldDefaults(registry: ComponentSchemaRegistry, holder: FieldHolder): SceneJsonObject {
    const values = holder.create() as Readonly<Record<string, unknown>>;
    const defaults: SceneJsonObject = {};
    for (const field of holder.fields) defaults[field.key] = encodedOrNull(registry, field, () => values[field.key], `${holder.name}.${field.key}`);
    return defaults;
}

export function encodedStructDefault(registry: ComponentSchemaRegistry, type: StructFieldType, path: string): SceneJsonValue {
    const present: StructFieldType = {...type, nullable: false};
    return encodedOrNull(registry, present, () => createStructValue(present, registry, path), path);
}
