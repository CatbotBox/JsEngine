import type {Component, Entity, World} from "@jsengine/engine/core";
import {EaseCurve} from "@jsengine/engine/animation";
import type {EaseCurveKey} from "@jsengine/engine/animation";
import {UiBox, UiInteractable, UiSize, UiTooltip} from "@jsengine/engine/ui";
import {CURVE_PRESETS, sameCurveKeys, UiCurveGraph, UiCurveGraphState} from "@jsengine/engine/ui/curve";
import type {CurvePreset} from "@jsengine/engine/ui/curve";
import {editorAppLookOf} from "./editorAppLook";
import {fillWidth} from "./dialogTree";
import {widgetOf} from "./inspectorDrawer";

export const CURVE_GRAPH_HINT = "Drag a key to move it and a handle to set its tangents (Shift: one side only). Double-click to add a key; Delete removes the selected key.";

const NO_KEYS: readonly EaseCurveKey[] = [];
const PRESETS_PER_ROW = 2;

export type CurveGraphAccess = "editable" | "readOnly";

export function curveGraphParts(world: World, rows: number): Component[] {
    const look = editorAppLookOf(world);
    const size: UiSize = Object.assign(fillWidth(), {heightMode: "fixed", height: rows});
    const box = Object.assign(new UiBox(), {background: look.fieldBackground, focusedBackground: look.fieldBackground, cornerRadius: look.fieldCornerRadius});
    return [Object.assign(new UiCurveGraph(), look.curveGraphColors), size, box, new UiInteractable(), Object.assign(new UiTooltip(), {text: CURVE_GRAPH_HINT})];
}

export function shownCurveKeys(world: World, graph: Entity): readonly EaseCurveKey[] {
    return widgetOf(world, graph, UiCurveGraph)?.curve?.keys ?? NO_KEYS;
}

export function isDraggingCurve(world: World, graph: Entity): boolean {
    return widgetOf(world, graph, UiCurveGraphState)?.draggedRangeOrNone !== undefined;
}

export function showCurveKeys(world: World, graph: Entity, keys: readonly EaseCurveKey[], access: CurveGraphAccess): void {
    const shown = widgetOf(world, graph, UiCurveGraph), interactable = widgetOf(world, graph, UiInteractable), disabled = access === "readOnly";
    if (shown === undefined || interactable === undefined) return;
    if (!sameCurveKeys(shownCurveKeys(world, graph), keys)) shown.curve = new EaseCurve(keys);
    if (interactable.disabled !== disabled) interactable.disabled = disabled;
}

export function clearCurveGraph(world: World, graph: Entity): void {
    const shown = widgetOf(world, graph, UiCurveGraph), interactable = widgetOf(world, graph, UiInteractable);
    if (shown?.curve !== undefined) shown.curve = undefined;
    if (interactable?.disabled === false) interactable.disabled = true;
}

export function curvePresetRows(): CurvePreset[][] {
    const rows: CurvePreset[][] = [];
    for (let from = 0; from < CURVE_PRESETS.length; from += PRESETS_PER_ROW) rows.push(CURVE_PRESETS.slice(from, from + PRESETS_PER_ROW));
    return rows;
}
