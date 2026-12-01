import type {Component} from "../core/component";
import {CHANNEL_MASK, GREEN_SHIFT, PACKED_RGB_MASK, RED_SHIFT} from "../rendering/packedRgb";
import type {EnumValue} from "../scene/fieldSchema";
import {isNumberSlots} from "../scene/fieldValueCodec";
import type {NumberSlots} from "../scene/fieldValueCodec";
import {MAX_VARINT, MIN_VARINT} from "./networkBytes";
import type {NetworkByteReader, NetworkByteWriter} from "./networkBytes";
import {ReplicatedFieldEncoding, ReplicatedSlotBlend} from "./replicationLayout";
import type {ReplicatedComponentLayout, ReplicatedFieldLayout, ReplicationLayout} from "./replicationLayout";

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
const UNSIGNED_SHIFT = 0;
const NOT_CARRIED = 0;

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

function isCountedInSteps(field: ReplicatedFieldLayout): boolean {
    return field.encoding === ReplicatedFieldEncoding.QuantizedVarint || field.encoding === ReplicatedFieldEncoding.ZigzagVarint;
}

function wireOfScalar(component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, scalar: number): number {
    switch (field.encoding) {
        case ReplicatedFieldEncoding.Float32:
            return Math.fround(scalar);
        case ReplicatedFieldEncoding.QuantizedVarint: {
            const steps = Math.round(scalar / field.quantizeStep);
            if (!isVarint(steps)) throw new RangeError(`${fieldPath(component, field)} = ${scalar} does not quantize to a varint with step ${field.quantizeStep}`);
            return steps;
        }
        case ReplicatedFieldEncoding.ZigzagVarint:
            if (!isVarint(scalar)) throw new RangeError(`${fieldPath(component, field)} = ${scalar} is not an integer a varint can hold`);
            return scalar;
        case ReplicatedFieldEncoding.Rgb:
            return (scalar >>> UNSIGNED_SHIFT) & PACKED_RGB_MASK;
        default:
            return scalar;
    }
}

function valueOfWire(field: ReplicatedFieldLayout, wire: number): number {
    return field.encoding === ReplicatedFieldEncoding.QuantizedVarint ? wire * field.quantizeStep : wire;
}

function encodeWire(writer: NetworkByteWriter, field: ReplicatedFieldLayout, wire: number): void {
    switch (field.encoding) {
        case ReplicatedFieldEncoding.Float32:
            writer.f32(wire);
            return;
        case ReplicatedFieldEncoding.QuantizedVarint:
        case ReplicatedFieldEncoding.ZigzagVarint:
            writer.varint(wire);
            return;
        case ReplicatedFieldEncoding.Boolean:
            writer.u8(wire);
            return;
        case ReplicatedFieldEncoding.EnumIndex:
            writer.varuint(wire);
            return;
        case ReplicatedFieldEncoding.Rgb:
            writer.u8((wire >>> RED_SHIFT) & CHANNEL_MASK);
            writer.u8((wire >>> GREEN_SHIFT) & CHANNEL_MASK);
            writer.u8(wire & CHANNEL_MASK);
            return;
        case ReplicatedFieldEncoding.TextColor:
            writer.u32(wire);
            return;
    }
}

function decodeWire(reader: NetworkByteReader, component: ReplicatedComponentLayout, field: ReplicatedFieldLayout): number {
    switch (field.encoding) {
        case ReplicatedFieldEncoding.Float32:
            return reader.f32();
        case ReplicatedFieldEncoding.QuantizedVarint:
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

function isSameWire(a: number, b: number): boolean {
    return a === b || (a !== a && b !== b);
}

export function encodeReplicatedComponent(writer: NetworkByteWriter, component: ReplicatedComponentLayout, instance: Component): void {
    const fields = component.fields;
    const values = valuesOf(instance);
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        if (field.isVector) {
            const vector = vectorOf(component, field, instance);
            for (let i = 0; i < field.slotCount; i++) encodeWire(writer, field, wireOfScalar(component, field, vector[i]));
        } else {
            encodeWire(writer, field, wireOfScalar(component, field, scalarOf(component, field, values[field.key])));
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
            for (let i = 0; i < field.slotCount; i++) vector[i] = valueOfWire(field, decodeWire(reader, component, field));
        } else {
            values[field.key] = valueOfScalar(field, valueOfWire(field, decodeWire(reader, component, field)));
        }
    }
}

export function decodeReplicatedComponentSlots(reader: NetworkByteReader, component: ReplicatedComponentLayout, slots: Float64Array, offset: number): void {
    const fields = component.fields;
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        const start = offset + field.slotOffset;
        for (let i = 0; i < field.slotCount; i++) slots[start + i] = valueOfWire(field, decodeWire(reader, component, field));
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

export function readReplicatedComponentWire(component: ReplicatedComponentLayout, instance: Component, wire: Float64Array): void {
    const fields = component.fields;
    const values = valuesOf(instance);
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        const start = component.slotOffset + field.slotOffset;
        if (field.isVector) {
            const vector = vectorOf(component, field, instance);
            for (let i = 0; i < field.slotCount; i++) wire[start + i] = wireOfScalar(component, field, vector[i]);
        } else {
            wire[start] = wireOfScalar(component, field, scalarOf(component, field, values[field.key]));
        }
    }
}

export function encodeReplicatedComponentWire(writer: NetworkByteWriter, component: ReplicatedComponentLayout, wire: Float64Array): void {
    const fields = component.fields;
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        const start = component.slotOffset + field.slotOffset;
        for (let i = 0; i < field.slotCount; i++) encodeWire(writer, field, wire[start + i]);
    }
}

export function decodeReplicatedComponentWire(reader: NetworkByteReader, component: ReplicatedComponentLayout, wire: Float64Array): void {
    const fields = component.fields;
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        const start = component.slotOffset + field.slotOffset;
        for (let i = 0; i < field.slotCount; i++) wire[start + i] = decodeWire(reader, component, field);
    }
}

export function wireToReplicatedSlots(component: ReplicatedComponentLayout, wire: Float64Array, slots: Float64Array): void {
    const fields = component.fields;
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f];
        const start = component.slotOffset + field.slotOffset;
        for (let i = 0; i < field.slotCount; i++) slots[start + i] = valueOfWire(field, wire[start + i]);
    }
}

export function replicatedSlotDiffers(current: Float64Array, baseline: Float64Array, slot: number): boolean {
    return !isSameWire(current[slot], baseline[slot]);
}

export function replicatedComponentDiffers(component: ReplicatedComponentLayout, current: Float64Array, baseline: Float64Array): boolean {
    const start = component.slotOffset;
    for (let i = start; i < start + component.slotCount; i++) {
        if (!isSameWire(current[i], baseline[i])) return true;
    }
    return false;
}

export function replicatedValuesDiffer(layout: ReplicationLayout, carried: Uint8Array, current: Float64Array, baseline: Float64Array): boolean {
    const components = layout.components;
    for (let c = 0; c < components.length; c++) {
        if (carried[c] !== NOT_CARRIED && replicatedComponentDiffers(components[c], current, baseline)) return true;
    }
    return false;
}

export function encodeReplicatedSlotDelta(
    writer: NetworkByteWriter,
    component: ReplicatedComponentLayout,
    field: ReplicatedFieldLayout,
    current: Float64Array,
    baseline: Float64Array,
    slot: number,
): void {
    if (!isCountedInSteps(field)) {
        encodeWire(writer, field, current[slot]);
        return;
    }
    const difference = current[slot] - baseline[slot];
    if (!isVarint(difference)) throw new RangeError(`${fieldPath(component, field)} changed by ${difference} steps, more than a varint can hold`);
    writer.varint(difference);
}

export function decodeReplicatedSlotDelta(reader: NetworkByteReader, component: ReplicatedComponentLayout, field: ReplicatedFieldLayout, wire: Float64Array, slot: number): void {
    if (!isCountedInSteps(field)) {
        wire[slot] = decodeWire(reader, component, field);
        return;
    }
    const updated = wire[slot] + reader.varint();
    if (!isVarint(updated)) throw reader.malformed(`moves ${fieldPath(component, field)} to ${updated} steps, outside the varint range`);
    wire[slot] = updated;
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
