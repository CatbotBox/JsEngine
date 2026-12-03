import {adornmentColumnsOf} from "../layout/flexStyle";
import {codeUnitLength} from "../text/codePoints";
import {lineWidthUnits, textLines} from "../text/textColumns";
import {visibleTextUnits} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import {wrapTextLines} from "../text/wrapTextLines";
import type {UiContentBox} from "./uiContentBox";
import type {UiDrawList} from "./uiDrawList";
import type {UiText} from "./uiText";
import {HALF} from "../../math/units";

export const ELLIPSIS_CODE_POINT = 0x2026;

const MEASURE_ONLY = undefined;

function fittingGlyphs(line: string, maxUnits: number, metrics: UiTextMetrics, listOrNone: UiDrawList | undefined): number {
    let used = 0;
    for (let i = 0; i < line.length;) {
        const codePoint = line.codePointAt(i)!;
        const advance = metrics.advanceOf(codePoint);
        if (used + advance > maxUnits) break;
        listOrNone?.addGlyph(codePoint, advance);
        used += advance;
        i += codeUnitLength(codePoint);
    }
    return used;
}

export function emitText(list: UiDrawList, text: Readonly<UiText>, content: UiContentBox): void {
    const metrics = list.textMetrics;
    const left = content.left + text.leadingColumns;
    const width = Math.max(0, content.width - adornmentColumnsOf(text));
    const lines = text.wrap === "word" ? wrapTextLines(text.text, width, metrics) : textLines(text.text);
    const maxUnits = visibleTextUnits(width, metrics);
    const ellipsisUnits = metrics.advanceOf(ELLIPSIS_CODE_POINT);
    for (let row = 0; row < lines.length && row < content.height; row++) {
        const line = lines[row];
        const ellipsis = text.overflow === "ellipsis" && lineWidthUnits(line, metrics) > maxUnits && ellipsisUnits <= maxUnits;
        const glyphUnits = ellipsis ? maxUnits - ellipsisUnits : maxUnits;
        const visible = fittingGlyphs(line, glyphUnits, metrics, MEASURE_ONLY) + (ellipsis ? ellipsisUnits : 0);
        if (visible <= 0) continue;
        const free = width - visible;
        const offset = text.alignX === "center" ? free * HALF : text.alignX === "end" ? free : 0;
        list.beginProseText(left + offset, content.top + row, text.foreground, text.background);
        fittingGlyphs(line, glyphUnits, metrics, list);
        if (ellipsis) list.addGlyph(ELLIPSIS_CODE_POINT, ellipsisUnits);
    }
}
