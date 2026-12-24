import type {FlexFormattedText, UiTextWrap} from "../layout/flexStyle";
import {NO_UI_STATE} from "../node/uiState";
import {storeCodePoints} from "../text/codePoints";
import {glyphColumnsOf} from "../text/textColumns";
import type {TextExtent} from "../text/textColumns";
import type {UiTextMetrics} from "../text/textMetrics";
import {richTextFaceOf, UI_RICH_TEXT_FONTS} from "./uiRichTextSpan";
import type {UiRichTextSpan} from "./uiRichTextSpan";

export const NO_LINK = -1;

const SPACE_CODE_POINT = 0x20;
const LINE_BREAK_CODE_POINT = 0x0a;
const LINE_BREAK_UNITS = 0;
const MIN_WRAP_UNITS = 1;
const NEVER_BROKEN_UNITS = -1;
const NOTHING_MEASURED: TextExtent = {widthUnits: 0, lines: 0};

export const FLOW_WIDTH_TOLERANCE_UNITS = 1e-3;

export interface RichTextLinkRun {
    readonly link: string;
    readonly spanIndex: number;
}

export interface RichTextLinkArea {
    readonly linkIndex: number;
    readonly row: number;
    readonly x: number;
    width: number;
}

const spanCodePoints: number[] = [];

export class RichTextFlow implements FlexFormattedText {
    public readonly links: RichTextLinkRun[] = [];
    private readonly _linkStates: number[] = [];
    private readonly _codePoints: number[] = [];
    private readonly _spanEnds: number[] = [];
    private readonly _linkOfSpan: number[] = [];
    private readonly _unitsBefore: number[] = [];
    private readonly _lineStarts: number[] = [];
    private readonly _lineEnds: number[] = [];
    private _metrics: UiTextMetrics | undefined;
    private _metricsVersion: number | undefined;
    private _extent = NOTHING_MEASURED;
    private _brokenWidth = NEVER_BROKEN_UNITS;
    private _breakCount = 0;

    public constructor(public readonly spans: readonly UiRichTextSpan[], public readonly wrap: UiTextWrap) {
        for (let i = 0; i < spans.length; i++) this.appendSpan(spans[i], i);
    }

    public get lineCount(): number {
        return this._lineStarts.length;
    }

    public get breakCount(): number {
        return this._breakCount;
    }

    public get codePoints(): readonly number[] {
        return this._codePoints;
    }

    public lineStart(row: number): number {
        return this._lineStarts[row];
    }

    public lineEnd(row: number): number {
        return this._lineEnds[row];
    }

    public spanEnd(spanIndex: number): number {
        return this._spanEnds[spanIndex];
    }

    public linkOf(spanIndex: number): number {
        return this._linkOfSpan[spanIndex] ?? NO_LINK;
    }

    public linkStateOf(linkIndex: number): number {
        return this._linkStates[linkIndex] ?? NO_UI_STATE;
    }

    public setLinkState(linkIndex: number, stateBits: number): void {
        this._linkStates[linkIndex] = stateBits;
    }

    public spanAt(glyph: number, fromSpan: number): number {
        let span = fromSpan;
        while (this._spanEnds[span] <= glyph) span++;
        return span;
    }

    public unitsBetween(startGlyph: number, endGlyph: number): number {
        return this._unitsBefore[endGlyph] - this._unitsBefore[startGlyph];
    }

    public advanceOf(glyph: number, span: number, metrics: UiTextMetrics): number {
        const codePoint = this._codePoints[glyph], shown = this.spans[span];
        return shown.font === UI_RICH_TEXT_FONTS.code ? glyphColumnsOf(codePoint) : metrics.advanceOf(codePoint, richTextFaceOf(shown));
    }

    public extentWith(metrics: UiTextMetrics): TextExtent {
        this.measureWith(metrics);
        return this._extent;
    }

    public lineCountAt(widthUnits: number, metrics: UiTextMetrics): number {
        this.breakAt(widthUnits, metrics);
        return this.lineCount;
    }

    public breakAt(widthUnits: number, metrics: UiTextMetrics): void {
        this.measureWith(metrics);
        const width = this.wrap === "word" ? Math.max(MIN_WRAP_UNITS, widthUnits) : Infinity;
        if (width === this._brokenWidth || Math.abs(width - this._brokenWidth) <= FLOW_WIDTH_TOLERANCE_UNITS) return;
        this._brokenWidth = width;
        this._breakCount++;
        this._lineStarts.length = 0;
        this._lineEnds.length = 0;
        for (let start = 0; start <= this._codePoints.length;) {
            const end = this.paragraphEnd(start);
            this.breakParagraph(start, this.trimmedEnd(start, end), width + FLOW_WIDTH_TOLERANCE_UNITS);
            start = end + 1;
        }
    }

    public linkAreas(): RichTextLinkArea[] {
        const areas: RichTextLinkArea[] = [];
        if (this.links.length === 0) return areas;
        for (let row = 0, span = 0; row < this.lineCount; row++) {
            const start = this._lineStarts[row], end = this._lineEnds[row];
            let open: RichTextLinkArea | undefined;
            for (let glyph = start; glyph < end;) {
                span = this.spanAt(glyph, span);
                const runEnd = Math.min(end, this._spanEnds[span]), linkIndex = this.linkOf(span), width = this.unitsBetween(glyph, runEnd);
                if (linkIndex === NO_LINK) open = undefined;
                else if (open?.linkIndex === linkIndex) open.width += width;
                else areas.push(open = {linkIndex, row, x: this.unitsBetween(start, glyph), width});
                glyph = runEnd;
            }
        }
        return areas;
    }

    private appendSpan(span: UiRichTextSpan, spanIndex: number): void {
        const codePoints = this._codePoints, collapsesSpaces = this.wrap === "word" && span.font !== UI_RICH_TEXT_FONTS.code;
        storeCodePoints(span.text, spanCodePoints);
        for (const codePoint of spanCodePoints) {
            if (collapsesSpaces && codePoint === SPACE_CODE_POINT && this.followsSpaceOrBreak()) continue;
            codePoints.push(codePoint);
        }
        this._spanEnds.push(codePoints.length);
        this._linkOfSpan.push(this.linkIndexOf(span, spanIndex));
    }

    private followsSpaceOrBreak(): boolean {
        const codePoints = this._codePoints;
        if (codePoints.length === 0) return true;
        const last = codePoints[codePoints.length - 1];
        return last === SPACE_CODE_POINT || last === LINE_BREAK_CODE_POINT;
    }

    private linkIndexOf(span: UiRichTextSpan, spanIndex: number): number {
        if (span.link === undefined || span.text.length === 0) return NO_LINK;
        const continued = spanIndex > 0 && this.spans[spanIndex - 1].link === span.link ? this._linkOfSpan[spanIndex - 1] : NO_LINK;
        return continued === NO_LINK ? this.links.push({link: span.link, spanIndex}) - 1 : continued;
    }

    private measureWith(metrics: UiTextMetrics): void {
        if (metrics === this._metrics && metrics.version === this._metricsVersion) return;
        this._metrics = metrics;
        this._metricsVersion = metrics.version;
        this._brokenWidth = NEVER_BROKEN_UNITS;
        const codePoints = this._codePoints, before = this._unitsBefore;
        let units = 0;
        before[0] = units;
        for (let glyph = 0, span = 0; glyph < codePoints.length; glyph++) {
            span = this.spanAt(glyph, span);
            units += codePoints[glyph] === LINE_BREAK_CODE_POINT ? LINE_BREAK_UNITS : this.advanceOf(glyph, span, metrics);
            before[glyph + 1] = units;
        }
        this._extent = this.measuredExtent();
    }

    private measuredExtent(): TextExtent {
        let widthUnits = 0, lines = 0;
        for (let start = 0; start <= this._codePoints.length; lines++) {
            const end = this.paragraphEnd(start);
            widthUnits = Math.max(widthUnits, this.unitsBetween(start, this.trimmedEnd(start, end)));
            start = end + 1;
        }
        return {widthUnits, lines};
    }

    private paragraphEnd(start: number): number {
        const lineBreak = this._codePoints.indexOf(LINE_BREAK_CODE_POINT, start);
        return lineBreak < 0 ? this._codePoints.length : lineBreak;
    }

    private trimmedEnd(start: number, end: number): number {
        if (this.wrap !== "word") return end;
        let trimmed = end;
        while (trimmed > start && this._codePoints[trimmed - 1] === SPACE_CODE_POINT) trimmed--;
        return trimmed;
    }

    private breakParagraph(start: number, end: number, limitUnits: number): void {
        const codePoints = this._codePoints;
        let lineStart = start, lineEnd = this.wrap === "word" ? start : end;
        while (lineEnd < end) {
            let wordStart = lineEnd;
            while (codePoints[wordStart] === SPACE_CODE_POINT) wordStart++;
            let wordEnd = wordStart;
            while (wordEnd < end && codePoints[wordEnd] !== SPACE_CODE_POINT) wordEnd++;
            if (this.unitsBetween(lineStart, wordEnd) > limitUnits) {
                if (lineEnd > lineStart) {
                    this.pushLine(lineStart, lineEnd);
                    lineStart = wordStart;
                }
                lineStart = this.breakInsideWord(lineStart, wordEnd, limitUnits);
            }
            lineEnd = wordEnd;
        }
        this.pushLine(lineStart, lineEnd);
    }

    private breakInsideWord(start: number, end: number, limitUnits: number): number {
        let lineStart = start;
        for (let glyph = start + 1; glyph < end; glyph++) {
            if (this.unitsBetween(lineStart, glyph + 1) <= limitUnits) continue;
            this.pushLine(lineStart, glyph);
            lineStart = glyph;
        }
        return lineStart;
    }

    private pushLine(start: number, end: number): void {
        this._lineStarts.push(start);
        this._lineEnds.push(end);
    }
}

export type ShownRichTextFlow = Pick<RichTextFlow,
    "spans" | "codePoints" | "lineCount" | "breakAt" | "lineStart" | "lineEnd" | "spanAt" | "spanEnd" | "unitsBetween" | "advanceOf" | "linkOf" | "linkStateOf" | "setLinkState">;
