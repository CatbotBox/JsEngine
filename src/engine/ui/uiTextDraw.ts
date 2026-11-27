import {TextColor} from "../rendering/textColor";
import {codeUnitLength} from "./text/codePoints";
import {glyphColumnsOf, lineColumns, textLines, wholeColumnsIn} from "./text/textColumns";
import {wrapTextLines} from "./text/wrapTextLines";
import type {UiContentBox} from "./uiContentBox";
import type {UiDrawList} from "./uiDrawList";
import type {UiText} from "./uiText";

export const ELLIPSIS_CODE_POINT = 0x2026;

const HALF = 0.5;

function addGlyphs(list: UiDrawList, line: string, maxColumns: number): void {
    let used = 0;
    for (let i = 0; i < line.length;) {
        const codePoint = line.codePointAt(i)!;
        const columns = glyphColumnsOf(codePoint);
        if (used + columns > maxColumns) return;
        list.addGlyph(codePoint, columns);
        used += columns;
        i += codeUnitLength(codePoint);
    }
}

export function emitText(list: UiDrawList, text: Readonly<UiText>, content: UiContentBox): void {
    const lines = text.wrap === "word" ? wrapTextLines(text.text, content.width) : textLines(text.text);
    const maxColumns = wholeColumnsIn(content.width);
    for (let row = 0; row < lines.length && row < content.height; row++) {
        const line = lines[row];
        const columns = lineColumns(line);
        const visible = Math.min(columns, maxColumns);
        if (visible === 0) continue;
        const ellipsis = text.overflow === "ellipsis" && columns > maxColumns;
        const free = content.width - visible;
        const offset = text.alignX === "center" ? free * HALF : text.alignX === "end" ? free : 0;
        if (TextColor.isDefault(text.background)) list.beginText(content.left + offset, content.top + row, text.foreground);
        else list.beginTextOnBackground(content.left + offset, content.top + row, text.foreground, text.background);
        addGlyphs(list, line, ellipsis ? visible - glyphColumnsOf(ELLIPSIS_CODE_POINT) : visible);
        if (ellipsis) list.addGlyph(ELLIPSIS_CODE_POINT, glyphColumnsOf(ELLIPSIS_CODE_POINT));
    }
}
