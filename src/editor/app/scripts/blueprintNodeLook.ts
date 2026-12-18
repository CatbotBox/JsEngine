import type {TextColor} from "@jsengine/engine/rendering";
import {EXEC_PIN_TYPE, isBlueprintAssetType} from "../../model/blueprints";
import type {BlueprintNodeLayout} from "../../model/blueprints";
import type {BlueprintNodeKind, EditorAppBlueprintLook} from "./blueprintLook";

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
