import {HeadingIds} from "./headingIds";
import type {MarkdownBlock, MarkdownCode, MarkdownComment, MarkdownHeading, MarkdownImage, MarkdownList, MarkdownQuote, MarkdownSpan, MarkdownTable} from "./markdownBlocks";
import {markdownText} from "./markdownBlocks";
import {MarkdownError} from "./markdownError";
import {markdownSpansOf} from "./markdownSpans";

interface Line {
    readonly text: string;
    readonly number: number;
}

interface ListMarker {
    readonly ordered: boolean;
    readonly number: number;
    readonly width: number;
}

type BlockPlace = "page" | "list" | "quote";

const BYTE_ORDER_MARK = "\uFEFF";
const LINE_BREAK = /\r?\n/;
const LEADING_WHITESPACE = /^\s*/;
const DEEPEST_HEADING = 4;
const HEADING = /^(#+)\s+(.*?)\s*$/;
const CLOSED_HEADING = /(?:^|\s)#+$/;
const OPENING_FENCE = /^(`{3,})(.*)$/;
const CLOSING_FENCE = /^ {0,3}(`{3,})\s*$/;
const CODE_LANGUAGE = /^[\w+#-]*$/;
const TILDE_FENCE = "~~~";
const RULE = /^-{3,}\s*$/;
const OTHER_RULE = /^([-*_])(?:\s*\1){2,}\s*$/;
const HEADING_UNDERLINE = /^(?:=+|-+)\s*$/;
const LIST_MARKER = /^(?:-|(\d+)\.) (?=\S)/;
const OTHER_LIST_MARKER = /^(?:[-*+]|\d+[.)])(?:\s|$)/;
const COMMENT_START = "<!--";
const COMMENT_END = "-->";
const QUOTE_MARKER = /^> ?/;
const ALERT = /^> ?\[!\w+\]/;
const TABLE_DELIMITER_ROW = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$|^\|\s*:?-+:?\s*\|\s*$/;
const TABLE_DELIMITER_CELL = /^-+$/;
const TABLE_CELL_PARTS = /\\.|[^\\]|\\$/g;
const HARD_BREAK_SPACES = /\s{2,}$/;
const IMAGE = /^!\[([^\[\]\\`*<]+)\]\(([^\s()<>\\]+)\)$/;
const LINKED_IMAGE = /^\[(!\[.*\]\([^()]*\))\]\(([^\s()<>\\]+)\)$/;
const IMAGE_START = /^\[?!\[/;

function isBlank(line: Line): boolean {
    return line.text.trim() === "";
}

function startsAnotherBlock({text}: Line): boolean {
    return text.startsWith("#")
        || text.startsWith(">")
        || text.startsWith(COMMENT_START)
        || text.startsWith(TILDE_FENCE)
        || OPENING_FENCE.test(text)
        || OTHER_RULE.test(text)
        || OTHER_LIST_MARKER.test(text);
}

function tableCells({text, number}: Line): string[] {
    const pieces = [""];
    for (const [part] of text.trim().matchAll(TABLE_CELL_PARTS)) {
        if (part === "|") pieces.push("");
        else pieces[pieces.length - 1] += part === "\\|" ? "|" : part;
    }
    const [beforeFirst, ...cells] = pieces;
    const afterLast = cells.pop();
    if (cells.length === 0 || beforeFirst !== "" || afterLast !== "") throw new MarkdownError(number, "a table row starts and ends with |; write \\| for the character itself");
    return cells.map(cell => cell.trim());
}

function imageOf(source: string): MarkdownImage | undefined {
    const linked = LINKED_IMAGE.exec(source);
    const image = IMAGE.exec(linked?.[1] ?? source);
    if (image === null) return undefined;
    const [, alt, path] = image;
    return linked === null ? {kind: "image", alt, path} : {kind: "image", alt, path, link: linked[2]};
}

class BlockReader {
    private _at = 0;

    public constructor(private readonly lines: readonly Line[], private readonly headingIds: HeadingIds, private readonly place: BlockPlace) {
    }

    public blocks(): MarkdownBlock[] {
        const blocks: MarkdownBlock[] = [];
        for (let line = this.skipBlankLines(); line !== undefined; line = this.skipBlankLines()) blocks.push(this.block(line));
        return blocks;
    }

    private block(line: Line): MarkdownBlock {
        const {text} = line;
        if (LEADING_WHITESPACE.exec(text)![0] !== "") this.fail(line, "spaces before the text mean code elsewhere; remove them, and put code between ``` lines");
        if (text.startsWith(COMMENT_START)) return this.comment(line);
        if (text.startsWith("#")) return this.heading(line);
        if (text.startsWith(">")) return this.quote(line);
        if (text.startsWith("|")) return this.table(line);
        if (text.startsWith(TILDE_FENCE)) this.fail(line, "code is put between ``` lines, not ~~~");
        if (OPENING_FENCE.test(text)) return this.code(line);
        if (RULE.test(text)) return this.rule();
        if (OTHER_RULE.test(text)) this.fail(line, "a rule is written ---");
        if (OTHER_LIST_MARKER.test(text)) return this.list(line);
        return this.paragraph(line);
    }

    private rule(): MarkdownBlock {
        this._at++;
        return {kind: "rule"};
    }

    private comment(first: Line): MarkdownComment {
        const texts: string[] = [];
        for (let line: Line | undefined = first; line !== undefined; line = this.current()) {
            this._at++;
            const text = line === first ? line.text.slice(COMMENT_START.length) : line.text;
            const end = text.indexOf(COMMENT_END);
            if (end < 0) {
                texts.push(text);
                continue;
            }
            if (text.slice(end + COMMENT_END.length).trim() !== "") this.fail(line, `a comment stands alone; put the text after ${COMMENT_END} on the next line`);
            texts.push(text.slice(0, end));
            return {kind: "comment", text: texts.join("\n").trim()};
        }
        return this.fail(first, `the comment is never closed; end it with ${COMMENT_END}`);
    }

    private heading(line: Line): MarkdownHeading {
        const heading = HEADING.exec(line.text);
        if (heading === null || heading[2] === "") return this.fail(line, "a heading is written \"# Text\"; write \\# for the character itself");
        const [, marks, text] = heading;
        if (marks.length > DEEPEST_HEADING) this.fail(line, `headings go ${DEEPEST_HEADING} levels deep; use at most ${"#".repeat(DEEPEST_HEADING)}`);
        if (CLOSED_HEADING.test(text)) this.fail(line, "a heading has # only in front; remove the # at the end");
        if (this.place !== "page") this.fail(line, `a heading cannot stand in a ${this.place}; use **bold** text`);
        this._at++;
        const spans = markdownSpansOf(text, line.number);
        return {kind: "heading", level: marks.length, spans, id: this.headingIds.idOf(markdownText(spans))};
    }

    private code(first: Line): MarkdownCode {
        const [, fence, information] = OPENING_FENCE.exec(first.text)!;
        const language = information.trim();
        if (!CODE_LANGUAGE.test(language)) this.fail(first, "only the name of a language can follow ```");
        const texts: string[] = [];
        this._at++;
        for (let line = this.current(); line !== undefined; line = this.current()) {
            this._at++;
            const closing = CLOSING_FENCE.exec(line.text);
            if (closing !== null && closing[1].length >= fence.length) return {kind: "code", language, text: texts.join("\n")};
            texts.push(line.text);
        }
        return this.fail(first, `the code is never closed; end it with a ${fence} line`);
    }

    private quote(first: Line): MarkdownQuote {
        if (ALERT.test(first.text)) this.fail(first, "alert boxes are not supported; write > **Note:** and the text");
        const lines: Line[] = [];
        for (let line = this.current(); line !== undefined && !isBlank(line); line = this.current()) {
            if (!QUOTE_MARKER.test(line.text)) this.fail(line, "start every line of a quote with >, and put an empty line after it");
            lines.push({text: line.text.replace(QUOTE_MARKER, ""), number: line.number});
            this._at++;
        }
        return {kind: "quote", blocks: this.inner(lines, "quote")};
    }

    private table(first: Line): MarkdownTable {
        const header = tableCells(first);
        this._at++;
        const delimiterRow = this.current();
        if (delimiterRow === undefined || !TABLE_DELIMITER_ROW.test(delimiterRow.text)) return this.fail(first, "the first row of a table needs a |---|---| row below it; write \\| for the character itself");
        const delimiters = tableCells(delimiterRow);
        if (!delimiters.every(cell => TABLE_DELIMITER_CELL.test(cell))) this.fail(delimiterRow, "table columns have no alignment; remove the colons");
        this.checkCellCount(delimiterRow, delimiters, header.length);
        this._at++;
        const rows: MarkdownSpan[][][] = [];
        for (let line = this.current(); line !== undefined && !isBlank(line); line = this.current()) {
            if (!line.text.startsWith("|")) this.fail(line, "put an empty line after the table");
            const cells = tableCells(line);
            this.checkCellCount(line, cells, header.length);
            rows.push(this.cellSpans(cells, line));
            this._at++;
        }
        return {kind: "table", header: this.cellSpans(header, first), rows};
    }

    private cellSpans(cells: readonly string[], line: Line): MarkdownSpan[][] {
        return cells.map(cell => markdownSpansOf(cell, line.number));
    }

    private checkCellCount(line: Line, cells: readonly string[], expected: number): void {
        if (cells.length !== expected) this.fail(line, `this row has ${cells.length} cells and the first row has ${expected}; give them the same number`);
    }

    private list(first: Line): MarkdownList {
        const {ordered} = this.listMarker(first);
        const items: MarkdownBlock[][] = [];
        for (let line: Line | undefined = first; line !== undefined && OTHER_LIST_MARKER.test(line.text) && !OTHER_RULE.test(line.text); line = this.skipBlankLines()) {
            const marker = this.listMarker(line);
            if (marker.ordered !== ordered) break;
            if (ordered && marker.number !== items.length + 1) this.fail(line, `number the entries of a list 1, 2, 3 (this is entry ${items.length + 1}); write ${marker.number}\\. for a number in the text`);
            items.push(this.inner(this.listItemLines(line, marker), "list"));
        }
        return {kind: "list", ordered, items};
    }

    private listMarker(line: Line): ListMarker {
        const marker = LIST_MARKER.exec(line.text);
        if (marker === null) return this.fail(line, "a list entry is written \"- text\" or \"1. text\", with one space; write \\ before the character for the character itself");
        return {ordered: marker[1] !== undefined, number: Number(marker[1]), width: marker[0].length};
    }

    private listItemLines(first: Line, {ordered, width}: ListMarker): Line[] {
        const lines: Line[] = [{text: first.text.slice(width), number: first.number}];
        this._at++;
        for (let line = this.current(); line !== undefined; line = this.current()) {
            const indentation = LEADING_WHITESPACE.exec(line.text)![0];
            if (isBlank(line)) {
                lines.push({text: "", number: line.number});
            } else if (indentation.startsWith(" ".repeat(width))) {
                lines.push({text: line.text.slice(width), number: line.number});
            } else if (indentation !== "") {
                this.fail(line, `start the line with ${width} spaces to keep it in the list entry above`);
            } else {
                const isNextItem = OTHER_LIST_MARKER.test(line.text) && this.listMarker(line).ordered === ordered;
                if (!isNextItem && lines[lines.length - 1].text !== "") this.fail(line, `start the line with ${width} spaces to keep it in the list entry above, or put an empty line after the list`);
                break;
            }
            this._at++;
        }
        return lines;
    }

    private paragraph(first: Line): MarkdownBlock {
        const lines: string[] = [];
        for (let line = this.current(); line !== undefined && !isBlank(line); line = this.current()) {
            if (line !== first) {
                if (HEADING_UNDERLINE.test(line.text)) this.fail(line, "a heading is written \"# Text\"; for a rule put an empty line before ---");
                if (startsAnotherBlock(line)) break;
                if (LEADING_WHITESPACE.exec(line.text)![0] !== "") this.fail(line, "remove the spaces before the text");
                if (line.text.startsWith("|")) this.fail(line, "put an empty line before a table; write \\| for the character itself");
            }
            if (TABLE_DELIMITER_ROW.test(line.text)) this.fail(line, "every row of a table starts and ends with |");
            if (HARD_BREAK_SPACES.test(line.text)) this.fail(line, "remove the spaces at the end of the line; to break a line, start a new paragraph");
            lines.push(line.text.trimEnd());
            this._at++;
        }
        const source = lines.join("\n");
        if (!IMAGE_START.test(source)) return {kind: "paragraph", spans: markdownSpansOf(source, first.number)};
        return imageOf(source) ?? this.fail(first, "an image stands alone, on one line between empty lines, as ![what it shows](path)");
    }

    private inner(lines: readonly Line[], place: BlockPlace): MarkdownBlock[] {
        return new BlockReader(lines, this.headingIds, place).blocks();
    }

    private current(): Line | undefined {
        return this.lines[this._at];
    }

    private skipBlankLines(): Line | undefined {
        while (this._at < this.lines.length && isBlank(this.lines[this._at])) this._at++;
        return this.current();
    }

    private fail(line: Line, problem: string): never {
        throw new MarkdownError(line.number, problem);
    }
}

export function parseMarkdown(source: string): readonly MarkdownBlock[] {
    const text = source.startsWith(BYTE_ORDER_MARK) ? source.slice(BYTE_ORDER_MARK.length) : source;
    const lines = text.split(LINE_BREAK).map((line, index) => ({text: line, number: index + 1}));
    return new BlockReader(lines, new HeadingIds(), "page").blocks();
}
