import type {Component} from "../core/component";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../rendering/packedRgb";
import type {EnumValue} from "../scene/fieldSchema";
import {isNumberSlots} from "../scene/fieldValueCodec";
import type {NumberSlots} from "../scene/fieldValueCodec";
import {MAX_VARINT, MIN_VARINT} from "./networkBytes";
import type {NetworkByteReader, NetworkByteWriter} from "./networkBytes";
import {ReplicatedFieldEncoding, ReplicatedSlotBlend} from "./replicationLayout";
import type {ReplicatedComponentLayout, ReplicatedFieldLayout} from "./replicationLayout";

type FieldValues = Record<string, unknown>;

const TRUE_SLOT = 1;
const FALSE_SLOT = 0;
const LARGEST_BOOLEAN_BYTE = 1;
const NEGATIVE_SIGN = -1;
const POSITIVE_SIGN = 1;
const ROTATION_X = 0;
const ROTATION_Y = 1;
const ROTATION_Z = 2;
const ROTATION_W = 3;
const ZERO_LENGTH = 0;

function valuesOf(instance: Component): FieldValues {
    return instance as unknown as FieldValues;
}

function fieldPath(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout): string {
    return `${component.schema.name}.${field.key}`;
}

function vectorOf(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, instance: Component): NumberSlots {
    const vector = valuesOf(instance)[field.key];
    if (isNumberSlots(vector) && vector.length === field.slotCount) return vector;
    throw new Error(`${fieldPath(component, field)} is not a ${field.slotCount}-element vector`);
}

function scalarOf(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, value: unknown): number {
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

function valueOfScalar(field: ReplicatedFieldLayout, scalar: number): unknown {
    switch (field.encoding) {
        case ReplicatedFieldEncoding.Boolean:
            return scalar !== FALSE_SLOT;
        case ReplicatedFieldEncoding.EnumIndex:
            return field.enumValues[scalar];
        default:
            return scalar;
    }
}

function isVarint(value: number): boolean {
    return Number.isInteger(value) && value >= MIN_VARINT && value <= MAX_VARINT;
}

function encodeScalar(writer: NetworkByteWriter, component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, scalar: number): void {
    switch (field.encoding) {
        case ReplicatedFieldEncoding.Float32:
            writer.f32(scalar);
            return;
        case ReplicatedFieldEncoding.QuantizedVarint: {
            const steps = Math.round(scalar / field.quantizeStep);
            if (!isVarint(steps)) throw new RangeError(`${fieldPath(component, field)} = ${scalar} does not quantize to a varint with step ${field.quantizeStep}`);
            writer.varint(steps);
            return;
        }
        case ReplicatedFieldEncoding.ZigzagVarint:
            if (!isVarint(scalar)) throw new RangeError(`${fieldPath(component, field)} = ${scalar} is not an integer a varint can hold`);
            writer.varint(scalar);
            return;
        case ReplicatedFieldEncoding.Boolean:
            writer.u8(scalar);
            return;
        case ReplicatedFieldEncoding.EnumIndex:
            writer.varuint(scalar);
            return;
        case ReplicatedFieldEncoding.Rgb:
            writer.u8((scalar >>> RED_SHIFT) & CHANNEL_MASK);
            writer.u8((scalar >>> GREEN_SHIFT) & CHANNEL_MASK);
            writer.u8(scalar & CHANNEL_MASK);
            return;
        case ReplicatedFieldEncoding.TextColor:
            writer.u32(scalar);
            return;
    }
}

function decodeScalar(reader: NetworkByteReader, component: ReplicatedComponentLayout, field: ReplicatedFieldLayout): number {
    switch (field.encoding) {
        case ReplicatedFieldEncoding.Float32:
            return reader.f32();
        case ReplicatedFieldEncoding.QuantizedVarint:
            return reader.varint() * field.quantizeStep;
        case ReplicatedFieldEncoding.ZigzagVarint:
            return reader.varint();
        case ReplicatedFieldEncoding.Boolean: {
            const byte = reader.u8();
            if (byte > LARGEST_BOOLEAN_BYTE) throw reader.malformed(`holds ${byte} for the boolean ${fieldPath(component, field)}`);
            return byte;
        }
        case ReplicatedFieldEncoding.EnumIndex: {
            const index = reader.varuint();
            if (index >= field.enumValues.length) throw reader.malformed(`holds member index ${index} for ${fieldPath(component, field)}, which has ${field.enumValues.length} members`);
            return index;
        }
        case ReplicatedFieldEncoding.Rgb: {
            const red = reader.u8();
            const green = reader.u8();
            return (red << RED_SHIFT) | (green << GREEN_SHIFT) | reader.u8();
        }
        case ReplicatedFieldEncoding.TextColor:
            return reader.u32();
    }
}

export function encodeReplicatedComponent(writer: NetworkByteWriter, component: ReplicatedComponentLayout, instance: Component): void {
    const fields = component.fields;
    const values = valuesOf(instance);
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        if (field.isVector) {
            const vector = vectorOf(component, field, instance);
            for (let i = 0; i < field.slotCount; i++) encodeScalar(writer, component, field, vector[i]);
        } else {
            encodeScalar(writer, component, field, scalarOf(component, field, values[field.key]));
        }
    }
}

export function decodeReplicatedComponent(reader: NetworkByteReader, component: ReplicatedComponentLayout, instance: Component): void {
    const fields = component.fields;
    const values = valuesOf(instance);
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        if (field.isVector) {
            const vector = vectorOf(component, field, instance);
            for (let i = 0; i < field.slotCount; i++) vector[i] = decodeScalar(reader, component, field);
        } else {
            values[field.key] = valueOfScalar(field, decodeScalar(reader, component, field));
        }
    }
}

export function decodeReplicatedComponentSlots(reader: NetworkByteReader, component: ReplicatedComponentLayout, slots: Float64Array, offset: number): void {
    const fields = component.fields;
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        const start = offset + field.slotOffset;
        for (let i = 0; i < field.slotCount; i++) slots[start + i] = decodeScalar(reader, component, field);
    }
}

export function readReplicatedComponentSlots(component: ReplicatedComponentLayout, instance: Component, slots: Float64Array, offset: number): void {
    const fields = component.fields;
    const values = valuesOf(instance);
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        const start = offset + field.slotOffset;
        if (field.isVector) {
            const vector = vectorOf(component, field, instance);
            for (let i = 0; i < field.slotCount; i++) slots[start + i] = vector[i];
        } else {
            slots[start] = scalarOf(component, field, values[field.key]);
        }
    }
}

function writeFieldSlots(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, slots: Float64Array, start: number, instance: Component): void {
    if (field.isVector) {
        const vector = vectorOf(component, field, instance);
        for (let i = 0; i < field.slotCount; i++) vector[i] = slots[start + i];
    } else {
        valuesOf(instance)[field.key] = valueOfScalar(field, slots[start]);
    }
}

export function writeReplicatedComponentSlots(component: ReplicatedComponentLayout, slots: Float64Array, offset: number, instance: Component): void {
    const fields = component.fields;
    for (let f = 0; f < fields.length; f++) writeFieldSlots(component, fields[f], slots, offset + fields[f].slotOffset, instance);
}

function lerpFieldSlots(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, older: Float64Array, olderStart: number, newer: Float64Array, newerStart: number, t: number, instance: Component): void {
    if (!field.isVector) {
        valuesOf(instance)[field.key] = older[olderStart] + (newer[newerStart] - older[olderStart]) * t;
        return;
    }
    const vector = vectorOf(component, field, instance);
    for (let i = 0; i < field.slotCount; i++) vector[i] = older[olderStart + i] + (newer[newerStart + i] - older[olderStart + i]) * t;
}

function normalizedLerpRotationSlots(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, older: Float64Array, olderStart: number, newer: Float64Array, newerStart: number, t: number, instance: Component): void {
    const ax = older[olderStart + ROTATION_X], ay = older[olderStart + ROTATION_Y], az = older[olderStart + ROTATION_Z], aw = older[olderStart + ROTATION_W];
    const nx = newer[newerStart + ROTATION_X], ny = newer[newerStart + ROTATION_Y], nz = newer[newerStart + ROTATION_Z], nw = newer[newerStart + ROTATION_W];
    const sign = ax * nx + ay * ny + az * nz + aw * nw < 0 ? NEGATIVE_SIGN : POSITIVE_SIGN;
    const x = ax + (sign * nx - ax) * t;
    const y = ay + (sign * ny - ay) * t;
    const z = az + (sign * nz - az) * t;
    const w = aw + (sign * nw - aw) * t;
    const length = Math.sqrt(x * x + y * y + z * z + w * w);
    const vector = vectorOf(component, field, instance);
    if (length === ZERO_LENGTH) {
        for (let i = 0; i < field.slotCount; i++) vector[i] = newer[newerStart + i];
        return;
    }
    vector[ROTATION_X] = x / length;
    vector[ROTATION_Y] = y / length;
    vector[ROTATION_Z] = z / length;
    vector[ROTATION_W] = w / length;
}

export function interpolateReplicatedComponentSlots(
    component: ReplicatedComponentLayout,
    older: Float64Array,
    olderOffset: number,
    newer: Float64Array,
    newerOffset: number,
    t: number,
    instance: Component,
): void {
    const fields = component.fields;
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        const olderStart = olderOffset + field.slotOffset;
        const newerStart = newerOffset + field.slotOffset;
        switch (field.blend) {
            case ReplicatedSlotBlend.Hold:
                writeFieldSlots(component, field, older, olderStart, instance);
                break;
            case ReplicatedSlotBlend.Lerp:
                lerpFieldSlots(component, field, older, olderStart, newer, newerStart, t, instance);
                break;
            case ReplicatedSlotBlend.NormalizedLerp:
                normalizedLerpRotationSlots(component, field, older, olderStart, newer, newerStart, t, instance);
                break;
        }
    }
}
