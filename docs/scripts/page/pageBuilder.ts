import type {Entity} from "@jsengine/engine/core";
import {markdownText} from "@jsengine/engine/markdown";
import type {MarkdownBlock, MarkdownCode, MarkdownHeading, MarkdownImage, MarkdownList, MarkdownQuote, MarkdownSpan, MarkdownTable} from "@jsengine/engine/markdown";
import type {UiRichTextSpan} from "@jsengine/engine/ui/richText";
import {filledBox, fixedSize} from "../look/uiNodes";
import type {UiNodes} from "../look/uiNodes";
import type {ReaderMetrics} from "../look/readerMetrics";
import type {PictureFinder} from "../stage/pictures";
import {codeSpansOf} from "../text/codeLines";
import {columnWidths} from "../text/columnWidths";
import {exampleMarkerOf} from "../text/exampleMarker";
import type {ExampleMarker} from "../text/exampleMarker";
import {linkTargetOf, pathFrom, writtenTarget} from "../text/linkTarget";
import type {ReaderPage} from "../text/pageTexts";
import type {DocsPalette} from "../../generated/config";

export interface PagePlan {
    readonly page: ReaderPage;
    readonly palette: Readonly<DocsPalette>;
    readonly metrics: ReaderMetrics;
    readonly repositoryUrl: string;
    readonly showsExamplesInText: boolean;
    readonly pictureAt: PictureFinder;
    readonly advanceOf: (codePoint: number) => number;
    readonly exampleRows: (marker: ExampleMarker, picturePath: string) => number;
}

export interface BuiltBlock {
    readonly entity: Entity;
    readonly gapRows: number;
    readonly headingId: string | undefined;
}

export interface PlacedExample {
    readonly marker: ExampleMarker;
    readonly alt: string;
    readonly picturePath: string;
    readonly block: number;
    readonly place: Entity | undefined;
}

export interface BuiltPage {
    readonly blocks: readonly BuiltBlock[];
    readonly examples: readonly PlacedExample[];
}

const BULLET = "•";
const NUMBER_SUFFIX = ".";
const MARKER_COLUMNS = 2;
const WIDE_MARKER_COLUMNS = 3;
const MOST_ONE_DIGIT_ITEMS = 9;
const QUOTE_COLUMNS = 2;
const CODE_PADDING_COLUMNS = 1;
const SIDES = 2;
const TABLE_GAP_COLUMNS = 2;
const LEAST_CELL_COLUMNS = 4;
const ROW_PADDING_ROWS = 0.4;
const LINED_HEADING_LEVEL = 2;
const NOTHING_ROWS = 0;
const NO_COLUMNS = 0;
const WORD_GAP = /\s+/;
export const CODE_FONT = "code";

export function showsExample(blocks: readonly MarkdownBlock[]): boolean {
    return blocks.some(block => block.kind === "comment" && exampleMarkerOf(block.text) !== undefined);
}

export class PageBuilder {
    private readonly _blocks: BuiltBlock[] = [];
    private readonly _examples: PlacedExample[] = [];

    public constructor(private readonly nodes: UiNodes, private readonly plan: PagePlan) {
    }

    public build(article: Entity, columns: number): BuiltPage {
        const {blocks} = this.plan.page;
        blocks.forEach((block, index) => {
            const previous = blocks[index - 1];
            const marker = previous?.kind === "comment" ? exampleMarkerOf(previous.text) : undefined;
            const gapRows = this.gapBefore(block, this._blocks.length === 0);
            if (block.kind === "comment") return;
            if (marker !== undefined && block.kind === "image") this.example(article, marker, block, columns);
            else this.add(this.nodes.column(article, columns, {paddingTop: gapRows}), gapRows, block, columns);
        });
        return {blocks: this._blocks, examples: this._examples};
    }

    private add(entity: Entity, gapRows: number, block: MarkdownBlock, columns: number): void {
        this.nodes.name(entity, block.kind);
        this._blocks.push({entity, gapRows, headingId: block.kind === "heading" ? block.id : undefined});
        this.block(entity, block, columns);
    }

    private example(article: Entity, marker: ExampleMarker, {alt, path}: MarkdownImage, columns: number): void {
        const {metrics, page, showsExamplesInText} = this.plan;
        const picturePath = pathFrom(page.address, path);
        const gapRows = showsExamplesInText ? metrics.blockGapRows : NOTHING_ROWS;
        const entity = this.nodes.column(article, columns, {paddingTop: gapRows});
        const rows = showsExamplesInText ? this.plan.exampleRows(marker, picturePath) : NOTHING_ROWS;
        this.nodes.name(entity, "example");
        const place = showsExamplesInText ? this.nodes.create("example place", entity, [Object.assign(fixedSize(columns), {minHeight: rows})]) : undefined;
        this._examples.push({marker, alt, picturePath, block: this._blocks.length, place});
        this._blocks.push({entity, gapRows, headingId: undefined});
    }

    private gapBefore(block: MarkdownBlock, isFirst: boolean): number {
        const {headingGapRows, blockGapRows} = this.plan.metrics;
        if (isFirst) return NOTHING_ROWS;
        return block.kind === "heading" ? headingGapRows[Math.min(block.level, headingGapRows.length) - 1] : blockGapRows;
    }

    private innerBlocks(parent: Entity, blocks: readonly MarkdownBlock[], columns: number): void {
        blocks.filter(block => block.kind !== "comment").forEach((block, index) => {
            const gap = index === 0 ? NOTHING_ROWS : block.kind === "list" ? this.plan.metrics.itemGapRows : this.plan.metrics.blockGapRows;
            this.block(gap === NOTHING_ROWS ? parent : this.nodes.column(parent, columns, {paddingTop: gap}), block, columns);
        });
    }

    private block(parent: Entity, block: MarkdownBlock, columns: number): void {
        const {palette} = this.plan;
        switch (block.kind) {
            case "heading": return this.heading(parent, block, columns);
            case "paragraph": return void this.nodes.name(this.nodes.richText(parent, this.spans(block.spans, palette.text), columns), "paragraph text");
            case "code": return this.code(parent, block, columns);
            case "list": return this.list(parent, block, columns);
            case "table": return this.table(parent, block, columns);
            case "quote": return this.quote(parent, block, columns);
            case "image": return this.image(parent, block, columns);
            case "rule": return void this.nodes.line(parent, columns, palette.line);
            case "comment": return;
        }
    }

    private spans(spans: readonly MarkdownSpan[], colour: DocsPalette["text"]): readonly UiRichTextSpan[] {
        const {page, palette, repositoryUrl} = this.plan;
        return spans.filter(span => span.kind !== "comment").map(({kind, text, link}) => {
            const target = link === undefined ? undefined : writtenTarget(linkTargetOf(page.address, link, repositoryUrl));
            const linked = target === undefined ? {} : {link: target};
            if (kind === "code") return {text, font: CODE_FONT, background: palette.raised, ...linked, ...target === undefined ? {foreground: colour} : {}};
            return target === undefined ? {text, foreground: kind === "text" ? colour : palette.strong} : {text, ...linked};
        });
    }

    private heading(parent: Entity, {level, spans}: MarkdownHeading, columns: number): void {
        const {palette, metrics} = this.plan;
        if (level === LINED_HEADING_LEVEL) {
            this.nodes.name(this.nodes.line(parent, columns, palette.line), "heading line");
            if (metrics.headingLineGapRows > NOTHING_ROWS) this.nodes.name(this.nodes.box(parent, columns, metrics.headingLineGapRows), "heading gap");
        }
        const scale = metrics.headingScales[Math.min(level, metrics.headingScales.length) - 1];
        this.nodes.name(this.nodes.richText(parent, this.spans(spans, palette.strong), columns, scale), "heading text");
    }

    private code(parent: Entity, {language, text}: MarkdownCode, columns: number): void {
        const {palette, metrics} = this.plan;
        const inner = columns - SIDES * CODE_PADDING_COLUMNS;
        const box = this.nodes.column(parent, columns, {
            paddingLeft: CODE_PADDING_COLUMNS, paddingTop: metrics.codePaddingRows, paddingBottom: metrics.codePaddingRows,
        }, [filledBox(palette.raised, metrics.cornerRadius)]);
        const lines = codeSpansOf(language, text, Math.floor(inner / metrics.codeScale));
        const spans = lines.map(({text: piece, colour}): UiRichTextSpan => ({text: piece, font: CODE_FONT, foreground: palette[colour ?? "text"]}));
        this.nodes.name(box, "code box");
        this.nodes.code(box, spans, inner + CODE_PADDING_COLUMNS, metrics.codeScale);
    }

    private list(parent: Entity, {ordered, items}: MarkdownList, columns: number): void {
        const {palette, metrics} = this.plan;
        const markerColumns = ordered && items.length > MOST_ONE_DIGIT_ITEMS ? WIDE_MARKER_COLUMNS : MARKER_COLUMNS;
        const list = this.nodes.name(this.nodes.column(parent, columns, {gap: metrics.itemGapRows}), "list items");
        items.forEach((item, index) => {
            const row = this.nodes.name(this.nodes.row(list, columns), "list item");
            this.nodes.name(this.nodes.richText(row, [{text: ordered ? `${index + 1}${NUMBER_SUFFIX}` : BULLET, foreground: palette.quiet}], markerColumns), "list item mark");
            this.innerBlocks(this.nodes.name(this.nodes.column(row, columns - markerColumns), "list item blocks"), item, columns - markerColumns);
        });
    }

    private quote(parent: Entity, {blocks}: MarkdownQuote, columns: number): void {
        const {palette, metrics} = this.plan;
        const outer = this.nodes.name(this.nodes.row(parent, columns), "quote row");
        this.nodes.create("quote bar", outer, [filledBox(palette.line, NOTHING_ROWS), fixedSize(metrics.markColumns)]);
        const inner = columns - QUOTE_COLUMNS;
        this.innerBlocks(this.nodes.name(this.nodes.column(outer, inner, {paddingLeft: QUOTE_COLUMNS - metrics.markColumns}), "quote blocks"), blocks, inner - QUOTE_COLUMNS + metrics.markColumns);
    }

    private image(parent: Entity, {alt, path, link}: MarkdownImage, columns: number): void {
        const {page, palette, metrics, pictureAt} = this.plan;
        const picture = pictureAt(pathFrom(page.address, path));
        if (picture !== undefined) this.nodes.picture(parent, picture, columns);
        if (picture === undefined || link !== undefined) this.nodes.richText(parent, this.spans([{kind: "text", text: alt, link}], palette.quiet), columns, metrics.smallScale);
    }

    private table(parent: Entity, {header, rows}: MarkdownTable, columns: number): void {
        const {palette, metrics} = this.plan;
        const all = [header, ...rows];
        const needs = header.map((_, column) => ({
            least: Math.max(LEAST_CELL_COLUMNS, ...all.map(row => this.longestWord(row[column] ?? []))),
            wanted: Math.max(LEAST_CELL_COLUMNS, ...all.map(row => this.widthOf(row[column] ?? []))),
        }));
        const widths = columnWidths(needs, columns, TABLE_GAP_COLUMNS);
        if (widths === undefined) return this.stackedTable(parent, header, rows, columns);
        const padding = metrics.itemGapRows === NOTHING_ROWS ? NOTHING_ROWS : ROW_PADDING_ROWS;
        all.forEach((cells, index) => {
            const row = this.nodes.name(this.nodes.row(parent, columns, {gap: TABLE_GAP_COLUMNS, paddingTop: padding, paddingBottom: padding}), "table row");
            widths.forEach((width, column) => this.nodes.name(this.nodes.richText(row, this.spans(cells[column] ?? [], index === 0 ? palette.strong : palette.text), width), "table cell"));
            if (index === 0 || padding !== NOTHING_ROWS) this.nodes.name(this.nodes.line(parent, columns, palette.line), "table line");
        });
    }

    private stackedTable(parent: Entity, header: MarkdownTable["header"], rows: MarkdownTable["rows"], columns: number): void {
        const {palette, metrics} = this.plan;
        for (const cells of rows) {
            const group = this.nodes.name(this.nodes.column(parent, columns, {paddingTop: metrics.itemGapRows, paddingBottom: metrics.blockGapRows}), "table row");
            header.forEach((title, column) => {
                const name: UiRichTextSpan = {text: `${markdownText(title)}  `, foreground: palette.quiet};
                this.nodes.name(this.nodes.richText(group, [name, ...this.spans(cells[column] ?? [], palette.text)], columns), "table cell");
            });
            this.nodes.line(parent, columns, palette.line);
        }
    }

    private widthOf(spans: readonly MarkdownSpan[]): number {
        return spans.reduce((total, span) => total + this.textWidth(span), 0);
    }

    private longestWord(spans: readonly MarkdownSpan[]): number {
        return Math.max(0, ...spans.flatMap(span => span.text.split(WORD_GAP).map(text => this.textWidth({...span, text}))));
    }

    private textWidth({kind, text}: MarkdownSpan): number {
        if (kind === "comment") return NO_COLUMNS;
        const characters = [...text];
        return kind === "code" ? characters.length : characters.reduce((total, character) => total + this.plan.advanceOf(character.codePointAt(0)!), 0);
    }
}
