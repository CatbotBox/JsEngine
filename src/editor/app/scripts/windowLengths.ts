import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {WINDOW_FONT, WINDOW_ROW_PX} from "./windowFont";

export const WINDOW_UNIT_PX = WINDOW_ROW_PX / SCREEN_UNIT_HEIGHT_PER_WIDTH;

const LENGTH_STEPS_PER_UNIT = 64;

function steppedUnits(units: number): number {
    return Math.round(units * LENGTH_STEPS_PER_UNIT) / LENGTH_STEPS_PER_UNIT;
}

export function pxAcross(px: number): number {
    return steppedUnits(px / WINDOW_UNIT_PX);
}

export function pxDown(px: number): number {
    return steppedUnits(px / WINDOW_ROW_PX);
}

export function remAcross(rem: number): number {
    return pxAcross(rem * WINDOW_FONT.sizePx);
}

export function remDown(rem: number): number {
    return pxDown(rem * WINDOW_FONT.sizePx);
}
