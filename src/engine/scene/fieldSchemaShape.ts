import type {EnumFieldType, FieldKind, FieldSchema, FieldType} from "./fieldSchema";

function isFieldKind(kind: unknown): kind is FieldKind {
    switch (kind) {
        case "number":
        case "integer":
        case "boolean":
        case "string":
        case "textLines":
        case "vec2":
        case "vec3":
        case "rotation":
        case "rgb":
        case "textColor":
        case "enum":
        case "entity":
        case "asset":
        case "list":
        case "struct":
        case "custom":
            return true;
        default:
            return false;
    }
}

export function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
}

export function quoted(keys: readonly string[]): string {
    return keys.map(key => JSON.stringify(key)).join(", ");
}

export function listElementPath(path: string): string {
    return `${path}[]`;
}

function validateEnumMembers(type: EnumFieldType, label: string, path: string): void {
    if (type.members.length === 0) throw new Error(`${label}: enum field "${path}" has no members`);
    const names = new Set<string>();
    const values = new Set<string | number>();
    for (const member of type.members) {
        if (names.has(member.name)) throw new Error(`${label}: enum field "${path}" repeats the member name "${member.name}"`);
        if (values.has(member.value)) throw new Error(`${label}: enum field "${path}" repeats the value ${JSON.stringify(member.value)}`);
        names.add(member.name);
        values.add(member.value);
    }
}

function validateTypeShape(type: FieldType, label: string, path: string): void {
    if (!isFieldKind(type.kind)) throw new Error(`${label}: field "${path}" has the unknown kind ${JSON.stringify(type.kind)}`);
    switch (type.kind) {
        case "enum":
            validateEnumMembers(type, label, path);
            return;
        case "asset":
            if (!isNonEmptyString(type.assetType)) throw new Error(`${label}: asset field "${path}" needs a non-empty assetType`);
            if (type.defaultPath !== undefined && !isNonEmptyString(type.defaultPath)) throw new Error(`${label}: asset field "${path}" has an empty defaultPath`);
            return;
        case "custom":
            if (!isNonEmptyString(type.typeName)) throw new Error(`${label}: custom field "${path}" needs a non-empty typeName`);
            return;
        case "list":
            if (typeof type.element !== "object" || type.element === null) throw new Error(`${label}: list field "${path}" needs an element type`);
            validateTypeShape(type.element, label, listElementPath(path));
            return;
        case "struct":
            if (!Array.isArray(type.fields)) throw new Error(`${label}: struct field "${path}" needs a fields array`);
            if (type.create !== undefined && typeof type.create !== "function") throw new Error(`${label}: struct field "${path}" has a create that is not a function`);
            validateFieldShapes(type.fields, label, `${path}.`);
            return;
        default:
            return;
    }
}

export function validateFieldShapes(fields: readonly FieldSchema[], label: string, prefix: string): void {
    const keys = new Set<string>();
    for (const field of fields) {
        if (typeof field.key !== "string" || field.key.length === 0) throw new Error(`${label}: every field needs a non-empty key`);
        const path = prefix + field.key;
        validateTypeShape(field, label, path);
        if (keys.has(field.key)) throw new Error(`${label}: field "${path}" is listed twice`);
        keys.add(field.key);
    }
}
