import type {World} from "@jsengine/engine/core";
import {uiTextMetricsOf} from "@jsengine/engine/ui";
import type {ReaderMetrics} from "./readerMetrics";

const SIDES = 2;

export type TextWidth = (text: string) => number;

export function textWidthOf(world: World): TextWidth {
    const metrics = uiTextMetricsOf(world);
    return text => [...text].reduce((total, character) => total + metrics.advanceOf(character.codePointAt(0)!), 0);
}

export function buttonColumnsOf(widthOf: TextWidth, {smallScale, buttonPaddingColumns}: ReaderMetrics, text: string): number {
    return Math.ceil(widthOf(text) * smallScale) + SIDES * buttonPaddingColumns;
}
