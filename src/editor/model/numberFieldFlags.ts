import type {NumberFieldOptions, SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {clampToRange, numberOfWire, POSITIVE_INFINITY_WIRE, wireNumber} from "./fieldValueText";
import {mixedValueOf} from "./multiSelection";

export interface FlagState {
    readonly on: boolean;
    readonly mixed: boolean;
}

export const NONE_FLAG_TEXT = "None";
export const UNCAPPED_FLAG_TEXT = "Uncapped";
export const NULL_NUMBER_PLACEHOLDER = "(none)";
export const UNCAPPED_PLACEHOLDER = "no cap";
export const FALLBACK_NUMBER = 0;

export function isNullValue(value: EditorFieldValue): boolean {
    return value === null;
}

export function isUncappedValue(value: EditorFieldValue): boolean {
    return value === POSITIVE_INFINITY_WIRE;
}

export function flagStateOf(values: readonly EditorFieldValue[], test: (value: EditorFieldValue) => boolean): FlagState {
    const on = values.length > 0 && values.every(test);
    return {on, mixed: !on && values.some(test)};
}

export function sharedFiniteNumber(values: readonly EditorFieldValue[]): number | undefined {
    const shared = mixedValueOf(values);
    const number = shared === undefined || shared.mixed ? undefined : numberOfWire(shared.value as SceneJsonValue);
    return number !== undefined && Number.isFinite(number) ? number : undefined;
}

export function boundedNumber(value: number, options: NumberFieldOptions | undefined, uncapped: boolean): SceneJsonValue {
    return wireNumber(clampToRange(value, options, uncapped));
}
