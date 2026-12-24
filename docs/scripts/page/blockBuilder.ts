import type {Entity} from "@jsengine/engine/core";
import {markdownText} from "@jsengine/engine/markdown";
import type {MarkdownBlock, MarkdownCode, MarkdownHeading, MarkdownImage, MarkdownList, MarkdownQuote, MarkdownTable} from "@jsengine/engine/markdown";
import {LINE_BREAK_RUN} from "../flow/flowRun";
import type {TextRun} from "../flow/flowRun";
import {CORNER_PX, HAIRLINE_PX} from "../look/readerMetrics";
import {maskCorners} from "../look/roundedLines";
import type {PictureFinder} from "../look/pictures";
import {AT_START, filledBox, fixedSize} from "../look/uiNodes";
import {codeMarkerOf} from "../text/codeMarker";
import type {CodeMarker} from "../text/codeMarker";
import {columnWidths} from "../text/columnWidths";
import {liveCodeValues} from "../text/liveCode";
import {pathFrom} from "../text/linkTarget";
import {scopeOfCode} from "../text/valueScope";
import {NO_WORLD} from "../flow/inlineText";
import {codeRuns} from "./codeRuns";
import type {PageParts} from "./pageParts";
import {SpanWidths} from "./spanWidths";

export type CodeFrame = "ownBox" | "joined";

const BULLET = "•";
const NUMBER_SUFFIX = ".";
const MARKER_COLUMNS = 2;
const WIDE_MARKER_COLUMNS = 3;
const MOST_ONE_DIGIT_ITEMS = 9;
const QUOTE_COLUMNS = 2;
const SIDES = 2;
const TABLE_GAP_COLUMNS = 2;
const LEAST_CELL_COLUMNS = 4;
const NOTHING_ROWS = 0;
const TITLE_GAP = "  ";
const HEADING_LINE_GAP_ROWS = 0;

export function markerBefore(before: MarkdownBlock | undefined): CodeMarker | undefined {
    return before?.kind === "comment" ? codeMarkerOf(before.text) : undefined;
}

export class BlockBuilder {
    private readonly _spanWidths: SpanWidths;

    public constructor(private readonly parts: PageParts, private readonly pictureAt: PictureFinder) {
        this._spanWidths = new SpanWidths(parts.plan.widths, parts.plan.nodes.metrics);
    }

    public add(parent: Entity, block: MarkdownBlock, before: MarkdownBlock | undefined, columns: number): void {
        const {palette, nodes} = this.parts.plan;
        switch (block.kind) {
            case "heading": return this.heading(parent, block, columns);
            case "paragraph": return void nodes.name(this.parts.sentence(parent, block.spans, columns, {colour: palette.text}), "paragraph text");
            case "code": return this.code(parent, block, markerBefore(before), columns, "ownBox");
            case "list": return this.list(parent, block, columns);
            case "table": return this.table(parent, block, columns);
            case "quote": return this.quote(parent, block, columns);
            case "image": return this.image(parent, block, columns);
            case "rule": return void nodes.line(parent, columns, palette.line);
            case "comment": return;
        }
    }

    public code(parent: Entity, code: MarkdownCode, marker: CodeMarker | undefined, columns: number, frame: CodeFrame): void {
        const {parts} = this, {language, text} = code, {nodes, palette} = parts.plan, {codePaddingColumns, codePaddingRows} = nodes.metrics;
        const outer = frame === "ownBox" ? this.edgedBox(parent, columns) : {entity: parent, columns};
        const box = nodes.name(nodes.column(outer.entity, outer.columns, {paddingLeft: codePaddingColumns, paddingTop: codePaddingRows, paddingBottom: codePaddingRows}, frame === "ownBox" ? [this.innerFill()] : []), "code box");
        const inner = outer.columns - SIDES * codePaddingColumns;
        const boxes = parts.world === NO_WORLD || marker === undefined ? [] : liveCodeValues(language, text, marker.live).map(place => ({place, run: parts.valueRun(place.name, scopeOfCode(marker, code, place.name), "code", text.slice(place.start, place.end))}));
        nodes.name(parts.lines(box, codeRuns(language, text, {columns: Math.floor(inner), palette, namesWorld: parts.namesWorld, boxes}), inner), "code text");
    }

    private edgedBox(parent: Entity, columns: number): {readonly entity: Entity, readonly columns: number} {
        const {nodes, palette} = this.parts.plan, {edgeColumns, edgeRows, cornerRadius} = nodes.metrics;
        const edge = nodes.column(parent, columns, {paddingLeft: edgeColumns, paddingRight: edgeColumns, paddingTop: edgeRows, paddingBottom: edgeRows}, [filledBox(palette.line, cornerRadius)]);
        return {entity: nodes.name(edge, "code edge"), columns: columns - SIDES * edgeColumns};
    }

    private innerFill() {
        const {nodes: {metrics: {cornerRadius, edgeColumns}}, palette} = this.parts.plan;
        return filledBox(palette.raised, Math.max(NOTHING_ROWS, cornerRadius - edgeColumns));
    }

    private innerBlocks(parent: Entity, blocks: readonly MarkdownBlock[], columns: number): void {
        const {nodes} = this.parts.plan;
        let isFirst = true;
        blocks.forEach((block, index) => {
            if (block.kind === "comment") return;
            const gap = isFirst ? NOTHING_ROWS : block.kind === "list" ? nodes.metrics.itemGapRows : nodes.metrics.blockGapRows;
            isFirst = false;
            this.add(gap === NOTHING_ROWS ? parent : nodes.column(parent, columns, {paddingTop: gap}), block, blocks[index - 1], columns);
        });
    }

    private heading(parent: Entity, {level, spans}: MarkdownHeading, columns: number): void {
        const {nodes, palette} = this.parts.plan, {headingScales} = nodes.metrics, scale = headingScales[Math.min(level, headingScales.length) - 1];
        nodes.name(this.parts.sentence(parent, spans, columns, {colour: palette.strong, font: "heading", scale, lineGapRows: HEADING_LINE_GAP_ROWS}), "heading text");
    }

    private list(parent: Entity, {ordered, items}: MarkdownList, columns: number): void {
        const {nodes, palette} = this.parts.plan, markerColumns = ordered && items.length > MOST_ONE_DIGIT_ITEMS ? WIDE_MARKER_COLUMNS : MARKER_COLUMNS;
        const list = nodes.name(nodes.column(parent, columns, {gap: nodes.metrics.itemGapRows}), "list items");
        items.forEach((item, index) => {
            const row = nodes.name(nodes.row(list, columns), "list item");
            const mark: TextRun = {kind: "text", text: ordered ? `${index + 1}${NUMBER_SUFFIX}` : BULLET, look: {font: "prose", foreground: palette.quiet}};
            nodes.name(this.parts.flow(row, [mark], markerColumns), "list item mark");
            this.innerBlocks(nodes.name(nodes.column(row, columns - markerColumns), "list item blocks"), item, columns - markerColumns);
        });
    }

    private quote(parent: Entity, {blocks}: MarkdownQuote, columns: number): void {
        const {nodes, palette} = this.parts.plan, {quoteBarColumns} = nodes.metrics;
        const outer = nodes.name(nodes.row(parent, columns), "quote row"), inner = columns - QUOTE_COLUMNS;
        nodes.create("quote bar", outer, [filledBox(palette.line, 0), fixedSize(quoteBarColumns)]);
        this.innerBlocks(nodes.name(nodes.column(outer, columns - quoteBarColumns, {paddingLeft: QUOTE_COLUMNS - quoteBarColumns}), "quote blocks"), blocks, inner);
    }

    private image(parent: Entity, {alt, path, link}: MarkdownImage, columns: number): void {
        const {nodes, page, palette} = this.parts.plan, picture = this.pictureAt(pathFrom(page.address, path));
        if (picture !== undefined) {
            const frame = nodes.create("picture frame", parent, [fixedSize(columns, nodes.pictureRows(picture, columns))]), size = {columns, rows: nodes.pictureRows(picture, columns)};
            nodes.layer(frame, "picture", size, AT_START, [nodes.imageOf(picture, size)]);
            if (nodes.drawsShapes) maskCorners(nodes.linesOf(nodes.drawing(frame, "picture corners", size)), size, {radiusPx: CORNER_PX - HAIRLINE_PX, atTop: true, atBottom: true}, {outside: palette.page, edge: palette.line});
        }
        if (picture === undefined || link !== undefined) this.parts.sentence(parent, [{kind: "text", text: alt, link}], columns, {colour: palette.quiet});
    }

    private table(parent: Entity, {header, rows}: MarkdownTable, columns: number): void {
        const {parts, _spanWidths: widthsOf} = this, {nodes, palette} = parts.plan, {cellPaddingRows: padding} = nodes.metrics;
        const all = [header, ...rows];
        const needs = header.map((_, column) => {
            const cells = all.map(row => widthsOf.needOf(row[column] ?? [], LEAST_CELL_COLUMNS));
            return {least: Math.max(...cells.map(({least}) => least)), wanted: Math.max(...cells.map(({wanted}) => wanted))};
        });
        const widths = columnWidths(needs, columns, TABLE_GAP_COLUMNS);
        if (widths === undefined) return this.stackedTable(parent, header, rows, columns);
        all.forEach((cells, index) => {
            const row = nodes.name(nodes.row(parent, columns, {gap: TABLE_GAP_COLUMNS, paddingTop: padding, paddingBottom: padding}), "table row");
            const look = index === 0 ? {colour: palette.strong, font: "heading"} as const : {colour: palette.text};
            widths.forEach((width, column) => nodes.name(parts.sentence(row, cells[column] ?? [], width, look), "table cell"));
            if (index === 0 || padding !== NOTHING_ROWS) nodes.name(nodes.line(parent, columns, palette.line), "table line");
        });
    }

    private stackedTable(parent: Entity, header: MarkdownTable["header"], rows: MarkdownTable["rows"], columns: number): void {
        const {parts} = this, {nodes, palette} = parts.plan, {cellPaddingRows, blockGapRows} = nodes.metrics;
        for (const cells of rows) {
            const group = nodes.name(nodes.column(parent, columns, {paddingTop: cellPaddingRows, paddingBottom: blockGapRows}), "table row");
            const runs = header.flatMap((title, column) => [
                ...column === 0 ? [] : [LINE_BREAK_RUN],
                {kind: "text", text: markdownText(title) + TITLE_GAP, look: {font: "prose", foreground: palette.quiet}} as const,
                ...parts.runsOf(cells[column] ?? [], {colour: palette.text}),
            ]);
            nodes.name(parts.flow(group, runs, columns), "table cell");
            nodes.line(parent, columns, palette.line);
        }
    }
}
