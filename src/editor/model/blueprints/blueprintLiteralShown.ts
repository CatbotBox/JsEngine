import {defaultBlueprintValue, isBlueprintAssetType, isBlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import type {BlueprintValue} from "../../../engine/blueprints/blueprintValues";
import type {SceneJsonValue} from "../../../engine/scene/sceneDocument";
import type {BlueprintReportPin} from "../../project/blueprintReportApi";
import {NO_REFERENCE_LABEL} from "../referenceChoices";
import {ANY_PIN_TYPE, PENDING_ENTITY_PIN_TYPE} from "./blueprintPinRules";

export type BlueprintLiteralControl = "text" | "toggle" | "pick";

export type BlueprintLiteralValue = SceneJsonValue | BlueprintValue;

export const ENTITY_PIN_TYPE = "entity";

const TEXT_TYPES: ReadonlySet<string> = new Set(["number", "integer", "string", "vec2", "vec3", ANY_PIN_TYPE]);
const ENTITY_TYPES: ReadonlySet<string> = new Set([ENTITY_PIN_TYPE, PENDING_ENTITY_PIN_TYPE]);
const TOGGLE_TYPE = "boolean";
const LITERAL_DECIMALS_SCALE = 1000;
const PATH_SEPARATOR = "/";
const VECTOR_SEPARATOR = ", ";
const NO_TEXT = "";
const CHECKBOX_CHARACTERS = 3;
const LITERAL_GAP_CHARACTERS = 1;
const NO_CHARACTERS = 0;

export function isEntityPinType(type: string): boolean {
    return ENTITY_TYPES.has(type);
}

export function literalControlOf(type: string): BlueprintLiteralControl | undefined {
    if (type === TOGGLE_TYPE) return "toggle";
    if (TEXT_TYPES.has(type)) return "text";
    return isEntityPinType(type) || isBlueprintAssetType(type) ? "pick" : undefined;
}

export function shownLiteralValue(type: string, valueOrNone: SceneJsonValue | undefined, fallbackOrNone: BlueprintValue | undefined): BlueprintLiteralValue | undefined {
    if (valueOrNone !== undefined) return valueOrNone;
    if (fallbackOrNone !== undefined) return fallbackOrNone;
    const control = literalControlOf(type);
    if (control === "pick") return null;
    if (type === ANY_PIN_TYPE) return NO_TEXT;
    return control !== undefined && isBlueprintValueType(type) ? defaultBlueprintValue(type) : undefined;
}

function numberText(value: number): string {
    return String(Math.round(value * LITERAL_DECIMALS_SCALE) / LITERAL_DECIMALS_SCALE);
}

export function literalTextOf(type: string, valueOrNone: BlueprintLiteralValue | undefined): string | undefined {
    const value = valueOrNone;
    if (value === undefined) return undefined;
    if (value === null) return literalControlOf(type) === "pick" ? NO_REFERENCE_LABEL : undefined;
    if (typeof value === "number") return numberText(value);
    if (typeof value === "boolean") return String(value);
    if (typeof value === "string") return isBlueprintAssetType(type) ? value.slice(value.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length) : JSON.stringify(value);
    if (Array.isArray(value) && value.every(item => typeof item === "number")) return `(${value.map(item => numberText(item as number)).join(VECTOR_SEPARATOR)})`;
    return undefined;
}

export function literalCharactersOf(pin: BlueprintReportPin, storedOrNone: SceneJsonValue | undefined): number {
    const shown = shownLiteralValue(pin.type, storedOrNone, pin.fallback);
    if (literalControlOf(pin.type) === "toggle" && typeof shown === "boolean") return CHECKBOX_CHARACTERS + LITERAL_GAP_CHARACTERS;
    const text = literalTextOf(pin.type, shown);
    return text === undefined ? NO_CHARACTERS : text.length + LITERAL_GAP_CHARACTERS;
}
