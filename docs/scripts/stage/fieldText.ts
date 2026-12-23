import type {Entity} from "@jsengine/engine/core";
import {resolveTextColorRgb, TextColor} from "@jsengine/engine/rendering";
import type {FieldSchema, FieldType, StructFieldType} from "@jsengine/engine/scene";
import {groupNameOf} from "./worldLook";
import type {LookedWorld} from "./worldLook";

export interface FieldText {
    readonly text: string;
    readonly colour?: TextColor;
}

const NOTHING = "none";
const EMPTY_TEXT = "empty";
const LEAST_ROUNDED_TO_WHOLE = 100;
const LEAST_ROUNDED_TO_TENTHS = 10;
const TENTHS = 1;
const HUNDREDTHS = 2;
const MOST_CHARACTERS = 60;
const MOST_LIST_ITEMS = 4;
const CUT = "…";
const BETWEEN = ", ";
const HEX_DIGITS = 6;
const HEX = 16;
const LAST_PATH_PART = /[^/]*$/;

function cut(text: string): string {
    return text.length <= MOST_CHARACTERS ? text : text.slice(0, MOST_CHARACTERS) + CUT;
}

export function roundedNumber(value: number): string {
    const size = Math.abs(value);
    const digits = size >= LEAST_ROUNDED_TO_WHOLE ? 0 : size >= LEAST_ROUNDED_TO_TENTHS ? TENTHS : HUNDREDTHS;
    return String(Number(value.toFixed(digits)) + 0);
}

function colourText(rgb: number): FieldText {
    return {text: `#${rgb.toString(HEX).padStart(HEX_DIGITS, "0")}`, colour: TextColor.packedRgb(rgb)};
}

function assetText(looked: LookedWorld, assetType: string, value: unknown): string {
    const path = looked.registry.assetType(assetType)?.pathOf(value);
    return path === undefined ? assetType : LAST_PATH_PART.exec(path)![0];
}

function listText(looked: LookedWorld, element: FieldType, items: readonly unknown[]): string {
    if (items.length === 0) return EMPTY_TEXT;
    const shown = items.slice(0, MOST_LIST_ITEMS).map(item => fieldTextOf(looked, element, item).text).join(BETWEEN);
    return cut(`${items.length}: ${shown}${items.length > MOST_LIST_ITEMS ? CUT : ""}`);
}

function structText(looked: LookedWorld, {fields}: StructFieldType, value: object): string {
    return cut(fields.map((field: FieldSchema) => `${field.key} ${fieldTextOf(looked, field, (value as Readonly<Record<string, unknown>>)[field.key]).text}`).join(BETWEEN));
}

export function fieldTextOf(looked: LookedWorld, type: FieldType, value: unknown): FieldText {
    if (value === undefined || value === null) return {text: NOTHING};
    switch (type.kind) {
        case "number":
        case "integer": return {text: roundedNumber(value as number)};
        case "vec2":
        case "vec3":
        case "rotation": return {text: Array.from(value as ArrayLike<number>, roundedNumber).join(BETWEEN)};
        case "rgb": return colourText(value as number);
        case "textColor": return TextColor.isDefault(value as TextColor) ? {text: "default"} : colourText(resolveTextColorRgb(value as TextColor, 0));
        case "asset": return {text: assetText(looked, type.assetType, value)};
        case "entity": return {text: looked.world.entityManager.exists(value as Entity) ? groupNameOf(looked, value as Entity) : NOTHING};
        case "enum": return {text: type.members.find(member => member.value === value)?.name ?? String(value)};
        case "list": return {text: listText(looked, type.element, value as readonly unknown[])};
        case "struct": return {text: structText(looked, type, value as object)};
        case "textLines": return {text: cut((value as readonly string[]).join(" "))};
        case "custom": return {text: type.typeName};
        case "boolean":
        case "string": return {text: value === "" ? EMPTY_TEXT : cut(String(value))};
    }
}
