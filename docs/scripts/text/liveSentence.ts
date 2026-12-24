import type {MarkdownSpan} from "@jsengine/engine/markdown";
import {liveNameOf} from "./exampleMarker";
import type {LiveName} from "./exampleMarker";

const LIVE_COMMENT = /^live:\s*(\S.*?)\s*$/s;
const PRESS_COMMENT = /^press:\s*(\S.*?)\s*$/s;
const NUMBER_AT_END = /(?<![\w.])-?\d+(?:\.\d+)?$/;

export type LiveSpan =
    | MarkdownSpan
    | {readonly kind: "value", readonly text: string, readonly name: LiveName}
    | {readonly kind: "press", readonly text: string, readonly action: string};

function valueSpans(span: MarkdownSpan, name: LiveName): readonly LiveSpan[] | undefined {
    if (span.link !== undefined) return undefined;
    if (span.kind === "code") return [{kind: "value", text: span.text, name}];
    const number = span.kind === "text" ? NUMBER_AT_END.exec(span.text) : null;
    if (number === null) return undefined;
    const before = span.text.slice(0, number.index);
    return [...before === "" ? [] : [{...span, text: before}], {kind: "value", text: number[0], name}];
}

function spansWithComment(span: MarkdownSpan, comment: string): readonly LiveSpan[] | undefined {
    const name = LIVE_COMMENT.exec(comment)?.[1], action = PRESS_COMMENT.exec(comment)?.[1];
    if (name !== undefined) return valueSpans(span, liveNameOf(name));
    const isPress = action !== undefined && span.kind === "strong" && span.link === undefined;
    return isPress ? [{kind: "press", text: span.text, action}] : undefined;
}

export function isLiveComment(commentText: string): boolean {
    return LIVE_COMMENT.test(commentText) || PRESS_COMMENT.test(commentText);
}

export function liveSpansOf(spans: readonly MarkdownSpan[]): readonly LiveSpan[] {
    return spans.flatMap((span, index) => {
        if (span.kind === "comment") return [];
        const next = spans[index + 1];
        return (next?.kind === "comment" ? spansWithComment(span, next.text) : undefined) ?? [span];
    });
}
