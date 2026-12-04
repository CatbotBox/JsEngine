import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {EDITOR_CSS_FONT, EDITOR_CSS_ROW_PX} from "./editorCssFont";

export const EDITOR_CSS_UNIT_PX = EDITOR_CSS_ROW_PX / SCREEN_UNIT_HEIGHT_PER_WIDTH;

const LENGTH_STEPS_PER_UNIT = 64;

function steppedUnits(units: number): number {
    return Math.round(units * LENGTH_STEPS_PER_UNIT) / LENGTH_STEPS_PER_UNIT;
}

export function cssPxAcross(px: number): number {
    return steppedUnits(px / EDITOR_CSS_UNIT_PX);
}

export function cssPxDown(px: number): number {
    return steppedUnits(px / EDITOR_CSS_ROW_PX);
}

export function cssRemAcross(rem: number): number {
    return cssPxAcross(rem * EDITOR_CSS_FONT.sizePx);
}

export function cssRemDown(rem: number): number {
    return cssPxDown(rem * EDITOR_CSS_FONT.sizePx);
}
