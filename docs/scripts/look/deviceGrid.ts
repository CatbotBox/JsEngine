import type {World} from "@jsengine/engine/core";
import {REQUESTED_UI_SCALE_RULE, UiDisplaySettings, UiScaleSnapping} from "@jsengine/engine/ui";
import {drawsShapes} from "./readerMetrics";

const TOLERANCE_UNITS = 1e-6;

export interface DeviceGrid {
    readonly wholeColumns: (columns: number) => number;
    readonly wholeRows: (rows: number) => number;
}

function wholeIn(perUnit: number): (units: number) => number {
    return units => Math.max(1, Math.floor(units * perUnit + TOLERANCE_UNITS)) / perUnit;
}

function wholeCells(units: number): number {
    return Math.max(1, Math.round(units));
}

export function deviceGridOf(world: World): DeviceGrid {
    if (!drawsShapes(world)) return {wholeColumns: wholeCells, wholeRows: wholeCells};
    const {resources} = world, rule = resources.tryGet(UiScaleSnapping) ?? REQUESTED_UI_SCALE_RULE, scale = rule.effectiveScale(resources.getOrCreate(UiDisplaySettings).scale);
    return {wholeColumns: wholeIn(rule.deviceUnitsPerUiUnitX(scale)), wholeRows: wholeIn(rule.deviceUnitsPerUiUnitY(scale))};
}
