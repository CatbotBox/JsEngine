import type {Component} from "../core/component";
import {CHANNEL_MASK, GREEN_SHIFT, PACKED_RGB_MASK, RED_SHIFT} from "../rendering/packedRgb";
import {MAX_VARINT, MIN_VARINT} from "./networkBytes";
import type {NetworkByteReader, NetworkByteWriter} from "./networkBytes";
import {ReplicatedFieldEncoding} from "./replicatedFieldLayout";
import type {ReplicatedFieldLayout} from "./replicatedFieldLayout";
import {fieldPath, scalarOf, valueOfScalar, valuesOf, vectorOf} from "./replicatedFieldValues";
import type {ReplicatedComponentLayout} from "./replicationLayout";

const LARGEST_BOOLEAN_BYTE = 1;
const UNSIGNED_SHIFT = 0;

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
