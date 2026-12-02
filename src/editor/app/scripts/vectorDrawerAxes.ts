import type {Entity, World} from "@jsengine/engine/core";
import {isVectorAxisMixed, NO_MIXED_AXES, UiVectorField, UiVectorFieldState, vectorAxisBit, vectorAxisValue} from "@jsengine/engine/ui";
import {isShownRounding} from "./numberDrawer";
import {focusedOrPressed, widgetOf} from "./inspectorDrawer";

export interface ShownVector {
    readonly values: readonly number[];
    readonly mixedAxes: number;
}

export function shownVectorOf(values: readonly number[], mixed: readonly boolean[]): ShownVector {
    let mixedAxes = NO_MIXED_AXES;
    mixed.forEach((axisMixed, axis) => {
        if (axisMixed) mixedAxes |= vectorAxisBit(axis);
    });
    return {values, mixedAxes};
}

export function showVector(world: World, entity: Entity, shown: ShownVector): boolean {
    const vector = widgetOf(world, entity, UiVectorField);
    if (vector === undefined) return false;
    const [x, y, z] = shown.values;
    if (x !== undefined) vector.x = x;
    if (y !== undefined) vector.y = y;
    if (z !== undefined) vector.z = z;
    vector.mixedAxes = shown.mixedAxes;
    return true;
}

export function editedVectorAxes(vector: Readonly<UiVectorField>, shown: ShownVector): number[] {
    const edited: number[] = [];
    shown.values.forEach((value, axis) => {
        const now = vectorAxisValue(vector, axis);
        const wasMixed = isVectorAxisMixed(shown, axis);
        const changed = wasMixed ? !isVectorAxisMixed(vector, axis) : now !== value && !isShownRounding(now, value, vector.decimals);
        if (changed) edited.push(axis);
    });
    return edited;
}

export function vectorEditing(world: World, entity: Entity): boolean {
    const state = widgetOf(world, entity, UiVectorFieldState);
    return focusedOrPressed(world, state === undefined ? [entity] : [entity, ...state.labels, ...state.values]);
}
