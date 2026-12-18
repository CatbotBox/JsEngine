import {isBlueprintAssetType} from "../../../engine/blueprints/blueprintValues";
import type {EditorBlueprintTraceValue} from "../../editorProtocol";
import {PENDING_ENTITY_PIN_TYPE} from "./blueprintPinRules";

export const MAX_TRACE_TEXT_CHARACTERS = 12;
export const TRACE_TEXT_ELLIPSIS = "…";
export const NO_ENTITY_TRACE_TEXT = "none";

const ENTITY_PIN_TYPE = "entity";
const ENTITY_PREFIX = "#";
const DECIMALS_SCALE = 1000;
const SMALLEST_ROUNDED = 1 / DECIMALS_SCALE;
const LARGEST_PLAIN = 1e6;
const SIGNIFICANT_DIGITS = 3;
const VECTOR_SEPARATOR = ", ";
const PATH_SEPARATOR = "/";
const NULL_TEXT = "null";

export function traceNumberText(value: number): string {
    const size = Math.abs(value);
    if (!Number.isFinite(value) || size >= LARGEST_PLAIN) return value.toPrecision(SIGNIFICANT_DIGITS);
    if (size > 0 && size < SMALLEST_ROUNDED) return String(Number(value.toPrecision(SIGNIFICANT_DIGITS)));
    return String(Math.round(value * DECIMALS_SCALE) / DECIMALS_SCALE);
}

function truncated(text: string): string {
    return text.length > MAX_TRACE_TEXT_CHARACTERS ? text.slice(0, MAX_TRACE_TEXT_CHARACTERS - TRACE_TEXT_ELLIPSIS.length) + TRACE_TEXT_ELLIPSIS : text;
}

function isEntityType(type: string): boolean {
    return type === ENTITY_PIN_TYPE || type === PENDING_ENTITY_PIN_TYPE;
}

export function traceValueText(type: string, value: EditorBlueprintTraceValue): string {
    if (isEntityType(type) && (typeof value === "number" || value === null)) return value === null ? NO_ENTITY_TRACE_TEXT : ENTITY_PREFIX + value;
    if (value === null) return NULL_TEXT;
    if (typeof value === "number") return traceNumberText(value);
    if (typeof value === "boolean") return String(value);
    if (typeof value === "string") return truncated(isBlueprintAssetType(type) ? value.slice(value.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length) : value);
    return `(${value.map(traceNumberText).join(VECTOR_SEPARATOR)})`;
}
