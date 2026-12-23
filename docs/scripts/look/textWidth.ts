import type {World} from "@jsengine/engine/core";
import {glyphColumnsOf, UI_HEADING_FACE, UI_PROSE_FACE, uiTextMetricsOf} from "@jsengine/engine/ui";
import type {UiRichTextFont} from "@jsengine/engine/ui/richText";
import type {ReaderMetrics} from "./readerMetrics";

const SIDES = 2;

export type TextWidth = (text: string) => number;
export type FontWidths = Readonly<Record<UiRichTextFont, TextWidth>>;

function widthOf(text: string, advanceOf: (codePoint: number) => number): number {
    let total = 0;
    for (const character of text) total += advanceOf(character.codePointAt(0)!);
    return total;
}

export function fontWidthsOf(world: World): FontWidths {
    const metrics = uiTextMetricsOf(world);
    return {
        prose: text => widthOf(text, codePoint => metrics.advanceOf(codePoint, UI_PROSE_FACE)),
        heading: text => widthOf(text, codePoint => metrics.advanceOf(codePoint, UI_HEADING_FACE)),
        code: text => widthOf(text, glyphColumnsOf),
    };
}

export function buttonColumnsOf({prose}: FontWidths, {smallScale, buttonPaddingColumns}: ReaderMetrics, text: string): number {
    return Math.ceil(prose(text) * smallScale) + SIDES * buttonPaddingColumns;
}
