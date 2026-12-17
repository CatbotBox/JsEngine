import type {TextColor} from "@jsengine/engine/rendering";
import {EXEC_PIN_TYPE, isBlueprintAssetType} from "../../model/blueprints";
import type {BlueprintNodeLayout} from "../../model/blueprints";
import type {BlueprintLiteral} from "./blueprintLiteralFields";
import type {BlueprintNodeKind, EditorAppBlueprintLook} from "./blueprintLook";

const LITERAL_DECIMALS_SCALE = 1000;
const PATH_SEPARATOR = "/";
const VECTOR_SEPARATOR = ", ";

export function nodeKindOf(node: BlueprintNodeLayout): BlueprintNodeKind {
    if (!node.reported || node.pins.length === 0) return "unknown";
    const execIn = node.pins.some(placed => placed.pin.direction === "in" && placed.pin.type === EXEC_PIN_TYPE);
    const execOut = node.pins.some(placed => placed.pin.direction === "out" && placed.pin.type === EXEC_PIN_TYPE);
    if (execIn) return "statement";
    return execOut ? "event" : "expression";
}

export function pinColorOf(look: EditorAppBlueprintLook, typeOrNone: string | undefined): TextColor {
    const wires = look.wires;
    if (typeOrNone === undefined) return wires.other;
    if (typeOrNone === EXEC_PIN_TYPE) return wires.exec;
    return wires.byType[typeOrNone] ?? (isBlueprintAssetType(typeOrNone) ? wires.asset : wires.other);
}

export function pinThicknessOf(look: EditorAppBlueprintLook, typeOrNone: string | undefined): number {
    return typeOrNone === EXEC_PIN_TYPE ? look.wires.execThickness : look.wires.dataThickness;
}

function numberText(value: number): string {
    return String(Math.round(value * LITERAL_DECIMALS_SCALE) / LITERAL_DECIMALS_SCALE);
}

export function literalTextOf(type: string, valueOrNone: BlueprintLiteral | undefined): string | undefined {
    const value = valueOrNone;
    if (value === undefined || value === null) return undefined;
    if (typeof value === "number") return numberText(value);
    if (typeof value === "boolean") return String(value);
    if (typeof value === "string") return isBlueprintAssetType(type) ? value.slice(value.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length) : JSON.stringify(value);
    if (Array.isArray(value) && value.every(item => typeof item === "number")) return `(${value.map(item => numberText(item as number)).join(VECTOR_SEPARATOR)})`;
    return undefined;
}
