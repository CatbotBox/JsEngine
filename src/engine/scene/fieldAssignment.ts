import type {FieldSchema, FieldType} from "./fieldSchema";

export type NumberSlots = {[index: number]: number, readonly length: number};

export function isNumberSlots(value: unknown): value is NumberSlots {
    return value instanceof Float32Array || Array.isArray(value);
}

function isVectorKind(kind: FieldType["kind"]): boolean {
    return kind === "vec2" || kind === "vec3" || kind === "rotation";
}

function isOwnDataField(target: object, key: string): boolean {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    return descriptor !== undefined && "value" in descriptor;
}

export function copiesVectorInPlace(target: object, field: FieldSchema): boolean {
    return isVectorKind(field.kind) && isOwnDataField(target, field.key);
}

export function assignFieldValue(target: object, field: FieldSchema, value: unknown): void {
    const values = target as Record<string, unknown>;
    const current = values[field.key];
    if (copiesVectorInPlace(target, field) && isNumberSlots(current) && isNumberSlots(value) && current.length === value.length) {
        for (let i = 0; i < current.length; i++) current[i] = value[i];
        return;
    }
    values[field.key] = value;
}
