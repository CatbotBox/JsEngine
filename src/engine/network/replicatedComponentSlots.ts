import type {Component} from "../core/component";
import {ReplicatedSlotBlend} from "./replicatedFieldLayout";
import type {ReplicatedFieldLayout} from "./replicatedFieldLayout";
import {scalarOf, valueOfScalar, valuesOf, vectorOf} from "./replicatedFieldValues";
import type {ReplicatedComponentLayout} from "./replicationLayout";

const NEGATIVE_SIGN = -1;
const POSITIVE_SIGN = 1;
const ROTATION_X = 0;
const ROTATION_Y = 1;
const ROTATION_Z = 2;
const ROTATION_W = 3;
const ZERO_LENGTH = 0;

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
