import type {Component} from "../core/component";
import type {EnumValue} from "../scene/fieldSchema";
import {isNumberSlots} from "../scene/fieldValueCodec";
import type {NumberSlots} from "../scene/fieldValueCodec";
import {ReplicatedFieldEncoding} from "./replicatedFieldLayout";
import type {ReplicatedFieldLayout} from "./replicatedFieldLayout";
import type {ReplicatedComponentLayout} from "./replicationLayout";

export type FieldValues = Record<string, unknown>;

const TRUE_SLOT = 1;
const FALSE_SLOT = 0;

export function valuesOf(instance: Component): FieldValues {
    return instance as unknown as FieldValues;
}

export function fieldPath(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout): string {
    return `${component.schema.name}.${field.key}`;
}

export function vectorOf(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, instance: Component): NumberSlots {
    const vector = valuesOf(instance)[field.key];
    if (isNumberSlots(vector) && vector.length === field.slotCount) return vector;
    throw new Error(`${fieldPath(component, field)} is not a ${field.slotCount}-element vector`);
}

export function scalarOf(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, value: unknown): number {
    switch (field.encoding) {
        case ReplicatedFieldEncoding.Boolean:
            if (typeof value !== "boolean") throw new Error(`${fieldPath(component, field)} holds ${String(value)}, not a boolean`);
            return value ? TRUE_SLOT : FALSE_SLOT;
        case ReplicatedFieldEncoding.EnumIndex: {
            const index = field.enumIndexByValue.get(value as EnumValue);
            if (index === undefined) throw new Error(`${fieldPath(component, field)} holds ${String(value)}, which is not one of its enum members`);
            return index;
        }
        default:
            if (typeof value !== "number") throw new Error(`${fieldPath(component, field)} holds ${String(value)}, not a number`);
            return value;
    }
}

export function valueOfScalar(field: ReplicatedFieldLayout, scalar: number): unknown {
    switch (field.encoding) {
        case ReplicatedFieldEncoding.Boolean:
            return scalar !== FALSE_SLOT;
        case ReplicatedFieldEncoding.EnumIndex:
            return field.enumValues[scalar];
        default:
            return scalar;
    }
}
