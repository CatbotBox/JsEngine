import {sceneJsonEquals} from "../../engine/scene/sceneDocument";
import type {SceneJsonValue} from "../../engine/scene";
import {defaultValueOf} from "./schemaValueDefaults";
import type {SchemaValueContext} from "./schemaValueDefaults";
import {isListSpelling, isNullableText, withoutNullable} from "./schemaTypeChoices";

export interface ConvertedValue {
    readonly value: SceneJsonValue;
    readonly reset: boolean;
}

type BaseConversion = (value: SceneJsonValue) => SceneJsonValue | undefined;

const LINE_BREAK = "\n";
const NO_VALUE: SceneJsonValue = null;

const BASE_CONVERSIONS: Readonly<Record<string, BaseConversion>> = {
    "integer>number": value => typeof value === "number" ? value : undefined,
    "number>integer": value => typeof value === "number" ? Math.round(value) : undefined,
    "string>textLines": value => typeof value !== "string" ? undefined : value.length === 0 ? [] : value.split(LINE_BREAK),
    "textLines>string": value => Array.isArray(value) && value.every(line => typeof line === "string") ? value.join(LINE_BREAK) : undefined,
};

function reset(to: SceneJsonValue, context: SchemaValueContext): ConvertedValue {
    return {value: defaultValueOf(to, context), reset: true};
}

function convertedList(from: SceneJsonValue[], to: SceneJsonValue[], value: SceneJsonValue, context: SchemaValueContext): ConvertedValue {
    if (!Array.isArray(value)) return reset(to, context);
    const elements = value.map(element => convertedValue(from[0], to[0], element, context));
    return elements.some(element => element.reset) ? reset(to, context) : {value: elements.map(element => element.value), reset: false};
}

function convertedText(from: string, to: string, value: SceneJsonValue, context: SchemaValueContext): ConvertedValue {
    const fromBase = withoutNullable(from);
    const toBase = withoutNullable(to);
    if (value === NO_VALUE && isNullableText(from)) return isNullableText(to) ? {value, reset: false} : {value: defaultValueOf(to, context), reset: false};
    if (fromBase === toBase) return {value, reset: false};
    const converted = BASE_CONVERSIONS[`${fromBase}>${toBase}`]?.(value);
    return converted === undefined ? reset(to, context) : {value: converted, reset: false};
}

export function convertedValue(from: SceneJsonValue, to: SceneJsonValue, value: SceneJsonValue, context: SchemaValueContext): ConvertedValue {
    if (sceneJsonEquals(from, to)) return {value, reset: false};
    if (isListSpelling(from) && isListSpelling(to)) return convertedList(from, to, value, context);
    if (typeof from === "string" && typeof to === "string") return convertedText(from, to, value, context);
    return reset(to, context);
}
