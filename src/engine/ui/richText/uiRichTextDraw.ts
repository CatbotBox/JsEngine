import {TextColor} from "../../rendering/textColor";
import {colorForState} from "../node/uiBox";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiDrawList} from "../node/uiDrawList";
import {resolvedColor} from "../node/uiStyleOverrides";
import {visibleTextUnits} from "../text/textMetrics";
import {FLOW_WIDTH_TOLERANCE_UNITS, NO_LINK} from "./richTextFlow";
import type {ShownRichTextFlow} from "./richTextFlow";
import {richTextFaceOf, UI_RICH_TEXT_FONTS} from "./uiRichTextSpan";
import type {UiRichTextSpan} from "./uiRichTextSpan";
import type {UiRichTextTheme} from "./uiRichTextTheme";

const TEXT_HEIGHT_UNITS = 1;

function linkForeground(own: TextColor, theme: Readonly<UiRichTextTheme>, stateBits: number): TextColor {
    const normal = resolvedColor(own, theme.linkForeground);
    return colorForState(stateBits, normal, theme.hoveredLinkForeground, theme.pressedLinkForeground, theme.focusedLinkForeground, normal);
}

function linkBackground(own: TextColor, theme: Readonly<UiRichTextTheme>, stateBits: number): TextColor {
    return colorForState(stateBits, own, theme.hoveredLinkBackground, theme.pressedLinkBackground, theme.focusedLinkBackground, own);
}

function beginRun(list: UiDrawList, span: UiRichTextSpan, x: number, y: number, widthUnits: number, foreground: TextColor, background: TextColor): void {
    if (span.font !== UI_RICH_TEXT_FONTS.code) {
        list.beginProseText(x, y, foreground, background, richTextFaceOf(span));
        return;
    }
    if (!TextColor.isDefault(background)) list.fillRect(x, y, widthUnits, TEXT_HEIGHT_UNITS, background);
    list.beginText(x, y, foreground);
}

function lastGlyphWithin(flow: ShownRichTextFlow, lineStart: number, runStart: number, runEnd: number, limitUnits: number): number {
    let end = runEnd;
    while (end > runStart && flow.unitsBetween(lineStart, end) > limitUnits) end--;
    return end;
}

export function emitRichText(list: UiDrawList, flow: ShownRichTextFlow, theme: Readonly<UiRichTextTheme>, content: UiContentBox, clipTop: number, clipBottom: number): void {
    const metrics = list.textMetrics;
    flow.breakAt(content.width, metrics);
    const limitUnits = visibleTextUnits(content.width, metrics) + FLOW_WIDTH_TOLERANCE_UNITS;
    const firstRow = Math.max(0, Math.floor(clipTop - content.top));
    const endRow = Math.min(flow.lineCount, Math.ceil(content.height), Math.ceil(clipBottom - content.top));
    for (let row = firstRow, spanIndex = 0; row < endRow; row++) {
        const lineStart = flow.lineStart(row), lineEnd = flow.lineEnd(row), y = content.top + row;
        for (let glyph = lineStart; glyph < lineEnd;) {
            spanIndex = flow.spanAt(glyph, spanIndex);
            const spanEnd = Math.min(lineEnd, flow.spanEnd(spanIndex)), shownEnd = lastGlyphWithin(flow, lineStart, glyph, spanEnd, limitUnits);
            if (shownEnd > glyph) emitRun(list, flow, spanIndex, theme, glyph, shownEnd, content.left + flow.unitsBetween(lineStart, glyph), y);
            if (shownEnd < spanEnd) break;
            glyph = spanEnd;
        }
    }
}

function emitRun(list: UiDrawList, flow: ShownRichTextFlow, spanIndex: number, theme: Readonly<UiRichTextTheme>, start: number, end: number, x: number, y: number): void {
    const span = flow.spans[spanIndex], linkIndex = flow.linkOf(spanIndex), stateBits = flow.linkStateOf(linkIndex);
    const ownForeground = span.foreground ?? TextColor.DEFAULT, ownBackground = span.background ?? TextColor.DEFAULT;
    const isLink = linkIndex !== NO_LINK;
    const foreground = isLink ? linkForeground(ownForeground, theme, stateBits) : ownForeground;
    const background = isLink ? linkBackground(ownBackground, theme, stateBits) : ownBackground;
    beginRun(list, span, x, y, flow.unitsBetween(start, end), foreground, background);
    for (let glyph = start; glyph < end; glyph++) list.addGlyph(flow.codePoints[glyph], flow.advanceOf(glyph, spanIndex, list.textMetrics));
}
