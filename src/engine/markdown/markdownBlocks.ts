export type MarkdownSpanKind = "text" | "strong" | "emphasis" | "code" | "comment";

export interface MarkdownSpan {
    readonly kind: MarkdownSpanKind;
    readonly text: string;
    readonly link?: string;
}

export interface MarkdownHeading {
    readonly kind: "heading";
    readonly level: number;
    readonly spans: readonly MarkdownSpan[];
    readonly id: string;
}

export interface MarkdownParagraph {
    readonly kind: "paragraph";
    readonly spans: readonly MarkdownSpan[];
}

export interface MarkdownCode {
    readonly kind: "code";
    readonly language: string;
    readonly text: string;
}

export interface MarkdownList {
    readonly kind: "list";
    readonly ordered: boolean;
    readonly items: readonly (readonly MarkdownBlock[])[];
}

export interface MarkdownTable {
    readonly kind: "table";
    readonly header: readonly (readonly MarkdownSpan[])[];
    readonly rows: readonly (readonly (readonly MarkdownSpan[])[])[];
}

export interface MarkdownQuote {
    readonly kind: "quote";
    readonly blocks: readonly MarkdownBlock[];
}

export interface MarkdownImage {
    readonly kind: "image";
    readonly alt: string;
    readonly path: string;
    readonly link?: string;
}

export interface MarkdownComment {
    readonly kind: "comment";
    readonly text: string;
}

export interface MarkdownRule {
    readonly kind: "rule";
}

export type MarkdownBlock =
    MarkdownHeading
    | MarkdownParagraph
    | MarkdownCode
    | MarkdownList
    | MarkdownTable
    | MarkdownQuote
    | MarkdownImage
    | MarkdownComment
    | MarkdownRule;

export const COMMENT_START = "<!--";
export const COMMENT_END = "-->";

export function markdownText(spans: readonly MarkdownSpan[]): string {
    return spans.filter(span => span.kind !== "comment").map(span => span.text).join("");
}
