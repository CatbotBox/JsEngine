import type {Component} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiOffset} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {fixedSize} from "./dialogTree";
import {cssPxAcross, cssPxDown} from "./editorCssLengths";

export const CHEVRON_COLUMNS = 1;
export const CHEVRON_ROWS = 1;
export const CHEVRON_HALF_WIDTH_CSS_PX = 3.5;
export const CHEVRON_HALF_HEIGHT_CSS_PX = 1.75;

const TRAILING_EDGE = 1;

export function drawChevron(lines: UiLines, color: TextColor): void {
    const halfWidth = cssPxAcross(CHEVRON_HALF_WIDTH_CSS_PX), halfHeight = cssPxDown(CHEVRON_HALF_HEIGHT_CSS_PX);
    const centreX = CHEVRON_COLUMNS * HALF, centreY = CHEVRON_ROWS * HALF;
    lines.clear();
    lines.polyline([centreX - halfWidth, centreX, centreX + halfWidth], [centreY - halfHeight, centreY + halfHeight, centreY - halfHeight], color);
}

export function chevronParts(color: TextColor): Component[] {
    const lines = new UiLines();
    drawChevron(lines, color);
    return [lines, fixedSize(CHEVRON_COLUMNS, CHEVRON_ROWS), Object.assign(new UiOffset(), {anchorX: TRAILING_EDGE, anchorY: HALF})];
}
