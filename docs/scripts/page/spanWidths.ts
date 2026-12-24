import type {MarkdownSpan} from "@jsengine/engine/markdown";
import type {FontWidths, TextWidth} from "../look/textWidth";
import type {ReaderMetrics} from "../look/readerMetrics";
import {liveSpansOf} from "../text/liveSentence";
import type {LiveSpan} from "../text/liveSentence";
import type {ColumnNeed} from "../text/columnWidths";

const SIDES = 2;
const WORD_GAP = /\s+/;

export class SpanWidths {
    public constructor(private readonly widths: FontWidths, private readonly metrics: ReaderMetrics) {
    }

    public needOf(spans: readonly MarkdownSpan[], least: number): ColumnNeed {
        const live = liveSpansOf(spans);
        return {
            least: Math.max(least, ...live.map(span => this.longestPart(span))),
            wanted: Math.max(least, live.reduce((total, span) => total + this.widthOf(span, span.text), 0)),
        };
    }

    private longestPart(span: LiveSpan): number {
        if (this.isKey(span)) return this.widthOf(span, span.text);
        return Math.max(...span.text.split(WORD_GAP).map(word => this.widthOf(span, word)));
    }

    private widthOf(span: LiveSpan, text: string): number {
        const {keyPaddingColumns, keyMarginColumns} = this.metrics;
        return this.fontOf(span)(text) + (this.isKey(span) ? SIDES * (keyPaddingColumns + keyMarginColumns) : 0);
    }

    private isKey({kind}: LiveSpan): boolean {
        return kind === "value" || kind === "press";
    }

    private fontOf({kind}: LiveSpan): TextWidth {
        if (kind === "code" || kind === "value") return this.widths.code;
        return kind === "strong" || kind === "emphasis" ? this.widths.heading : this.widths.prose;
    }
}
