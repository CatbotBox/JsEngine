import {DEFAULT_VECTOR_AXIS_LABELS, MAX_VECTOR_AXES, MIN_VECTOR_AXES, NO_MIXED_AXES} from "./uiVectorField";
import type {UiVectorField} from "./uiVectorField";

export type UiVectorAxisKey = "x" | "y" | "z" | "w";

export type UiVectorFieldView = Readonly<Omit<UiVectorField, "labels">> & {readonly labels: readonly string[]};

export const VECTOR_AXIS_KEYS: readonly UiVectorAxisKey[] = ["x", "y", "z", "w"];

const FIRST_AXIS_BIT = 1;

export function vectorAxisCount(field: Readonly<Pick<UiVectorField, "axes">>): number {
    const axes = Math.round(field.axes);
    if (!Number.isFinite(axes)) return MIN_VECTOR_AXES;
    return Math.min(MAX_VECTOR_AXES, Math.max(MIN_VECTOR_AXES, axes));
}

export function vectorAxisValue(field: Readonly<Pick<UiVectorField, UiVectorAxisKey>>, axis: number): number {
    return field[VECTOR_AXIS_KEYS[axis]];
}

export function setVectorAxisValue(field: Pick<UiVectorField, UiVectorAxisKey>, axis: number, value: number): void {
    field[VECTOR_AXIS_KEYS[axis]] = value;
}

export function vectorAxisLabel(field: {readonly labels: readonly string[]}, axis: number): string {
    return field.labels[axis] ?? DEFAULT_VECTOR_AXIS_LABELS[axis];
}

export function vectorValues(field: UiVectorFieldView): number[] {
    const values: number[] = [];
    const count = vectorAxisCount(field);
    for (let axis = 0; axis < count; axis++) values.push(vectorAxisValue(field, axis));
    return values;
}

export function vectorAxisBit(axis: number): number {
    return FIRST_AXIS_BIT << axis;
}

export function isVectorAxisMixed(field: Readonly<Pick<UiVectorField, "mixedAxes">>, axis: number): boolean {
    return (field.mixedAxes & vectorAxisBit(axis)) !== NO_MIXED_AXES;
}
