import type {Entity} from "../../engine/core";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {eulerDegreesOfQuaternion, eulerDegreeText} from "./fieldValueText";
import type {EulerDegrees} from "./fieldValueText";
import {InvalidFieldText, numericOf} from "./fieldValueEdits";
import {componentOfIndex, mixedValueOf} from "./multiSelection";
import type {RotationEulerCache} from "./rotationEulerCache";

export interface InspectedField {
    readonly entities: readonly Entity[];
    readonly typeName: string;
    readonly key: string;
}

export const VEC2_AXES = 2;
export const VEC3_AXES = 3;

const UNREADABLE_ROTATION: EulerDegrees = [Number.NaN, Number.NaN, Number.NaN];
const SINGLE_VALUE = 1;

export function vectorComponents(value: EditorFieldValue, length: number): SceneJsonValue[] {
    if (!Array.isArray(value) || value.length !== length) throw new InvalidFieldText(`${JSON.stringify(value)} is not ${length} numbers`);
    return [...value];
}

export function withVectorComponent(value: EditorFieldValue, length: number, index: number, component: SceneJsonValue): SceneJsonValue {
    const components = vectorComponents(value, length);
    components[index] = component;
    return components;
}

export function vectorAxisNumbers(values: readonly EditorFieldValue[], index: number): number[] {
    return componentOfIndex(values, index).map(numericOf);
}

export function sharedVectorAxis(values: readonly EditorFieldValue[], index: number): EditorFieldValue | undefined {
    const shared = mixedValueOf(componentOfIndex(values, index));
    return shared === undefined || shared.mixed ? undefined : shared.value;
}

export function rotationDegreesOf(rotations: RotationEulerCache, field: InspectedField, values: readonly EditorFieldValue[]): EulerDegrees[] {
    return values.map((value, index) => {
        const entity = field.entities[index];
        if (entity !== undefined) return rotations.degreesFor(entity, field.typeName, field.key, value);
        return values.length === SINGLE_VALUE ? eulerDegreesOfQuaternion(value) : UNREADABLE_ROTATION;
    });
}

export function sharedEulerAxisText(degrees: readonly EulerDegrees[], index: number): string | undefined {
    const texts = degrees.map(entry => eulerDegreeText(entry[index]));
    const first = texts[0];
    return first !== undefined && texts.every(text => text === first) ? first : undefined;
}

export function degreesWithAxis(degrees: readonly EulerDegrees[], index: number, map: (current: number, entityIndex: number) => number): EulerDegrees[] {
    return degrees.map((entry, entityIndex): EulerDegrees => {
        const updated: [number, number, number] = [entry[0], entry[1], entry[2]];
        updated[index] = map(entry[index], entityIndex);
        return updated;
    });
}

export function areFiniteDegrees(degrees: readonly EulerDegrees[]): boolean {
    return degrees.every(entry => entry.every(Number.isFinite));
}

export function rememberRotationDegrees(rotations: RotationEulerCache, field: InspectedField, stored: readonly EditorFieldValue[], degrees: readonly EulerDegrees[]): void {
    stored.forEach((value, index) => {
        const entity = field.entities[index];
        if (entity !== undefined && degrees[index] !== undefined) rotations.remember(entity, field.typeName, field.key, value as SceneJsonValue, degrees[index]);
    });
}
