import type {TextColor} from "../../rendering/textColor";
import {codeUnitLength} from "../text/codePoints";
import {glyphColumnsOf} from "../text/textColumns";
import type {UiDrawList} from "../node/uiDrawList";

export function emitProseRun(list: UiDrawList, left: number, top: number, color: TextColor, text: string): void {
    const metrics = list.textMetrics;
    list.beginProseText(left, top, color);
    for (let i = 0; i < text.length;) {
        const codePoint = text.codePointAt(i)!;
        list.addGlyph(codePoint, metrics.advanceOf(codePoint));
        i += codeUnitLength(codePoint);
    }
}

export function emitGlyphRun(list: UiDrawList, left: number, top: number, color: TextColor, text: string): void {
    list.beginText(left, top, color);
    for (let i = 0; i < text.length;) {
        const codePoint = text.codePointAt(i)!;
        list.addGlyph(codePoint, glyphColumnsOf(codePoint));
        i += codeUnitLength(codePoint);
    }
}
