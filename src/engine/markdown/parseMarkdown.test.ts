import {describe, expect, test} from "../testing/harness";
import {markdownText, MarkdownError, parseMarkdown} from "./index";
import type {MarkdownBlock, MarkdownSpan} from "./index";

function text(value: string): MarkdownSpan {
    return {kind: "text", text: value};
}

function code(value: string): MarkdownSpan {
    return {kind: "code", text: value};
}

function paragraph(...spans: readonly MarkdownSpan[]): MarkdownBlock {
    return {kind: "paragraph", spans};
}

function spansOf(source: string): readonly MarkdownSpan[] {
    const [block, ...others] = parseMarkdown(source);
    if (block.kind !== "paragraph" || others.length > 0) throw new Error(`${source} is more than one paragraph`);
    return block.spans;
}

function headingIdsOf(source: string): string[] {
    return parseMarkdown(source).flatMap(block => block.kind === "heading" ? [block.id] : []);
}

function errorOf(source: string): MarkdownError {
    try {
        parseMarkdown(source);
    } catch (error) {
        if (error instanceof MarkdownError) return error;
        throw error;
    }
    throw new Error(`${JSON.stringify(source)} was read without an error`);
}

function expectRefused(source: string, line: number, advice: string): void {
    const error = errorOf(source);
    expect(`${source} -> ${error.message.includes(advice) ? advice : error.message}`).toBe(`${source} -> ${advice}`);
    expect(`${source} -> line ${error.line}`).toBe(`${source} -> line ${line}`);
    expect(error.message.startsWith(`line ${line}: `)).toBe(true);
}

describe("Markdown blocks", () => {
    test("headings have a level, their spans and GitHub's id, numbered when it repeats", () => {
        expect(parseMarkdown("# The `World` class\n\n#### Deep")).toEqual([
            {kind: "heading", level: 1, spans: [text("The "), code("World"), text(" class")], id: "the-world-class"},
            {kind: "heading", level: 4, spans: [text("Deep")], id: "deep"},
        ]);
        expect(headingIdsOf("# What's new, in 2.0?\n## Move & turn\n## snake_case - or not\n## Größe")).toEqual(["whats-new-in-20", "move--turn", "snake_case---or-not", "größe"]);
        expect(headingIdsOf("# A\n# A\n# A-1\n# A\n# B")).toEqual(["a", "a-1", "a-1-1", "a-2", "b"]);
    });

    test("a paragraph joins its lines with spaces and ends at an empty line or at the next block", () => {
        expect(parseMarkdown("one\ntwo \nthree\n\nfour\n## Five\nsix\n- seven")).toEqual([
            paragraph(text("one two three")),
            paragraph(text("four")),
            {kind: "heading", level: 2, spans: [text("Five")], id: "five"},
            paragraph(text("six")),
            {kind: "list", ordered: false, items: [[paragraph(text("seven"))]]},
        ]);
    });

    test("line ends may be CRLF, a byte order mark is skipped, and an empty page has no blocks", () => {
        expect(parseMarkdown("\uFEFF# A\r\n\r\nb\r\nc\r\n")).toEqual([{kind: "heading", level: 1, spans: [text("A")], id: "a"}, paragraph(text("b c"))]);
        expect(parseMarkdown("\n \n")).toEqual([]);
    });

    test("code keeps its text exactly, with its language", () => {
        expect(parseMarkdown("```ts\nif (a) {\n\n    b(\"*\");\n}\n```\nafter")).toEqual([{kind: "code", language: "ts", text: "if (a) {\n\n    b(\"*\");\n}"}, paragraph(text("after"))]);
        expect(parseMarkdown("```\n```")).toEqual([{kind: "code", language: "", text: ""}]);
        expect(parseMarkdown("````md\n```ts\n```\n````")).toEqual([{kind: "code", language: "md", text: "```ts\n```"}]);
    });

    test("lists nest and their entries hold any blocks", () => {
        expect(parseMarkdown("- one\n  more\n- two\n  - inner\n\n    second\n\n  ```sh\n  bun\n    run\n  ```\n- three")).toEqual([{
            kind: "list", ordered: false, items: [
                [paragraph(text("one more"))],
                [
                    paragraph(text("two")),
                    {kind: "list", ordered: false, items: [[paragraph(text("inner")), paragraph(text("second"))]]},
                    {kind: "code", language: "sh", text: "bun\n  run"},
                ],
                [paragraph(text("three"))],
            ],
        }]);
    });

    test("ordered entries count from 1, empty lines between entries keep the list together, and another marker starts another list", () => {
        const items = Array.from({length: 10}, (_, index) => `${index + 1}. entry`);
        const [long] = parseMarkdown(`${items.join("\n")}\n    more`);
        expect(long.kind === "list" && long.ordered && long.items.length).toBe(items.length);
        expect(long.kind === "list" && long.items[items.length - 1]).toEqual([paragraph(text("entry more"))]);
        expect(parseMarkdown("1. a\n\n2. b\n\n- c\n\n---")).toEqual([
            {kind: "list", ordered: true, items: [[paragraph(text("a"))], [paragraph(text("b"))]]},
            {kind: "list", ordered: false, items: [[paragraph(text("c"))]]},
            {kind: "rule"},
        ]);
    });

    test("tables have spans in every cell, and \\| is a character of the cell", () => {
        expect(parseMarkdown("| Key | What |\n|---|------|\n| `a\\|b` | **bold** \\| x |\n|  | [y](z.md) |\n\nafter")).toEqual([
            {
                kind: "table",
                header: [[text("Key")], [text("What")]],
                rows: [
                    [[code("a|b")], [{kind: "strong", text: "bold"}, text(" | x")]],
                    [[], [{kind: "text", text: "y", link: "z.md"}]],
                ],
            },
            paragraph(text("after")),
        ]);
    });

    test("quotes hold blocks", () => {
        expect(parseMarkdown("> one\n> two\n>\n> - three")).toEqual([
            {kind: "quote", blocks: [paragraph(text("one two")), {kind: "list", ordered: false, items: [[paragraph(text("three"))]]}]},
        ]);
    });

    test("an image alone on its line is a block, with the link around it", () => {
        expect(parseMarkdown("![A flock](flock.png)\n\n[![Play](play.png)](../x.md)")).toEqual([
            {kind: "image", alt: "A flock", path: "flock.png"},
            {kind: "image", alt: "Play", path: "play.png", link: "../x.md"},
        ]);
    });

    test("comments stand on their own lines, right before another block or inside a paragraph's lines", () => {
        expect(parseMarkdown("<!-- code: a.ts#B -->\n```ts\n```\n<!--\none\ntwo\n-->\ntext\n<!-- end -->")).toEqual([
            {kind: "comment", text: "code: a.ts#B"},
            {kind: "code", language: "ts", text: ""},
            {kind: "comment", text: "one\ntwo"},
            paragraph(text("text")),
            {kind: "comment", text: "end"},
        ]);
    });
});

describe("Markdown comments inside a sentence", () => {
    const comment = (value: string): MarkdownSpan => ({kind: "comment", text: value});

    test("a comment is a span where it stands, also right after a word, a code span, bold text and a link", () => {
        expect(spansOf("0.6<!-- live: PhysicsBody.friction --> is")).toEqual([text("0.6"), comment("live: PhysicsBody.friction"), text(" is")]);
        expect(spansOf("`a`<!--b-->**c**<!-- d -->[e](f.md)<!-- g\nh -->")).toEqual([
            code("a"), comment("b"), {kind: "strong", text: "c"}, comment("d"), {kind: "text", text: "e", link: "f.md"}, comment("g\nh"),
        ]);
    });

    test("what a comment says is not read as Markdown, and in code it is text", () => {
        expect(spansOf("a<!-- **b [c `d` <i> -->")).toEqual([text("a"), comment("**b [c `d` <i>")]);
        expect(spansOf("`a <!-- b -->`")).toEqual([code("a <!-- b -->")]);
        expect(spansOf("**a<!-- ** --> b**")).toEqual([{kind: "strong", text: "a"}, comment("**"), {kind: "strong", text: " b"}]);
    });

    test("lists, tables, quotes and headings hold them, and the text and ids leave them out", () => {
        const spans = [text("a"), comment("b")];
        expect(parseMarkdown("- a<!-- b -->\n\n> a<!-- b -->\n\n| a<!-- b --> |\n|---|\n| a<!-- b --> |\n\n# a<!-- b -->")).toEqual([
            {kind: "list", ordered: false, items: [[paragraph(...spans)]]},
            {kind: "quote", blocks: [paragraph(...spans)]},
            {kind: "table", header: [spans], rows: [[spans]]},
            {kind: "heading", level: 1, spans, id: "a"},
        ]);
        expect(markdownText([...spans, text("c")])).toBe("ac");
    });
});

describe("Markdown spans", () => {
    test("bold, italic and code text, also inside words and next to punctuation", () => {
        expect(spansOf("a **b c** *d*, `e *f* \\n` (**g**)")).toEqual([
            text("a "), {kind: "strong", text: "b c"}, text(" "), {kind: "emphasis", text: "d"}, text(", "), code("e *f* \\n"), text(" ("), {kind: "strong", text: "g"}, text(")"),
        ]);
        expect(spansOf("un*believ*able")).toEqual([text("un"), {kind: "emphasis", text: "believ"}, text("able")]);
        expect(spansOf("**two\nlines**")).toEqual([{kind: "strong", text: "two lines"}]);
    });

    test("code spans may be fenced by more backticks, with a space inside", () => {
        expect(spansOf("`` a`b `` ` ` `a\nb`")).toEqual([code("a`b"), text(" "), code(" "), text(" "), code("a b")]);
    });

    test("links carry their address on every span of their text", () => {
        expect(spansOf("see [the `World` *class*](../a/b.md#c-d) and [x](https://example.com/a?b=c&d=e)")).toEqual([
            text("see "),
            {kind: "text", text: "the ", link: "../a/b.md#c-d"},
            {kind: "code", text: "World", link: "../a/b.md#c-d"},
            {kind: "text", text: " ", link: "../a/b.md#c-d"},
            {kind: "emphasis", text: "class", link: "../a/b.md#c-d"},
            text(" and "),
            {kind: "text", text: "x", link: "https://example.com/a?b=c&d=e"},
        ]);
        expect(spansOf("**bold [link](a.md)**")).toEqual([{kind: "strong", text: "bold "}, {kind: "strong", text: "link", link: "a.md"}]);
        expect(spansOf("[`a[0]`](b.md)")).toEqual([{kind: "code", text: "a[0]", link: "b.md"}]);
    });

    test("backslashes escape punctuation and stay in front of anything else", () => {
        expect(spansOf("\\*a\\* \\[b\\] \\<c> \\`d\\` C:\\folder \\\\ 1986\\. \\# \\_e_")).toEqual([text("*a* [b] <c> `d` C:\\folder \\ 1986. # _e_")]);
    });

    test("characters that mean nothing on GitHub stay as they are", () => {
        expect(spansOf("2 * 3 < 4, snake_case_name, a > b, R&D & co, ~5 m to ~6 m, wow! x] {y} http www 50%")).toEqual([text("2 * 3 < 4, snake_case_name, a > b, R&D & co, ~5 m to ~6 m, wow! x] {y} http www 50%")]);
        expect(spansOf("many   spaces\there")).toEqual([text("many spaces here")]);
    });

    test("plain text of spans", () => {
        expect(markdownText(spansOf("a **b** `c` [d](e)"))).toBe("a b c d");
    });
});

describe("Markdown that is refused", () => {
    test("other block syntax names its line and what to write instead", () => {
        expectRefused("a\n\n<div>x</div>", 3, "write \\<");
        expectRefused("Title\n=====", 2, "a heading is written \"# Text\"");
        expectRefused("Title\n---", 2, "a heading is written \"# Text\"");
        expectRefused("##### Five", 1, "use at most ####");
        expectRefused("a\n#b", 2, "write \\#");
        expectRefused("# ", 1, "a heading is written");
        expectRefused("## a ##", 1, "remove the # at the end");
        expectRefused("- # a", 1, "cannot stand in a list");
        expectRefused("> # a", 1, "cannot stand in a quote");
        expectRefused("a\n\n    code", 3, "put code between ``` lines");
        expectRefused("a\n  b", 2, "remove the spaces before the text");
        expectRefused("~~~\na\n~~~", 1, "not ~~~");
        expectRefused("```ts {1}\n```", 1, "only the name of a language");
        expectRefused("a\n```ts\nb", 2, "the code is never closed");
        expectRefused("***", 1, "a rule is written ---");
        expectRefused("a\n* * *", 2, "a rule is written ---");
        expectRefused("[a]: b.md", 1, "a link is written [text](address)");
        expectRefused("<!-- a", 1, "the comment is never closed");
        expectRefused("<!-- a -->b", 1, "a comment stands alone");
    });

    test("lists that GitHub would show differently", () => {
        expectRefused("* a", 1, "\"- text\"");
        expectRefused("+ a", 1, "\"- text\"");
        expectRefused("1) a", 1, "\"1. text\"");
        expectRefused("-   a", 1, "with one space");
        expectRefused("- a\n-", 2, "with one space");
        expectRefused("- a\n* b", 2, "\"- text\"");
        expectRefused("2. a", 1, "number the entries of a list 1, 2, 3");
        expectRefused("1. a\n1. b", 2, "this is entry 2");
        expectRefused("It came out in\n1986. A good year", 2, "write 1986\\.");
        expectRefused("- a\nb", 2, "start the line with 2 spaces");
        expectRefused("1. a\n  - b", 2, "start the line with 3 spaces");
        expectRefused("1. a\n- b", 2, "put an empty line after the list");
        expectRefused("- [ ] a", 1, "write \\[");
    });

    test("tables and quotes that GitHub would show differently", () => {
        expectRefused("| a |", 1, "|---|---|");
        expectRefused("| a |\n| b |", 1, "|---|---|");
        expectRefused("| a | b |\n|:--|---|", 2, "remove the colons");
        expectRefused("| a | b |\n|---|", 2, "this row has 1 cells and the first row has 2");
        expectRefused("| a | b |\n|---|---|\n| c |", 3, "this row has 1 cells");
        expectRefused("| a |\n|---|\nb", 3, "put an empty line after the table");
        expectRefused("a\n| b |\n|---|", 2, "put an empty line before a table");
        expectRefused("a | b\n---|---", 2, "starts and ends with |");
        expectRefused("| a", 1, "starts and ends with |");
        expectRefused("> a\nb", 2, "start every line of a quote with >");
        expectRefused("> [!NOTE]\n> a", 1, "write > **Note:**");
    });

    test("other span syntax", () => {
        expectRefused("a\nb<br>", 2, "write \\<");
        expectRefused("a\nb <!-- c\n\nd -->", 2, "the comment is never closed in this paragraph");
        expectRefused("- a <!-- b\n- c -->", 1, "the comment is never closed in this paragraph");
        expectRefused("a <!DOCTYPE html>", 1, "HTML is not supported");
        expectRefused("a <!-- b --><i>c</i>", 1, "HTML is not supported");
        expectRefused("[<!-- b -->](a.md)", 1, "a link is written");
        expectRefused("<https://example.com>", 1, "HTML is not supported");
        expectRefused("see https://example.com", 1, "write [text](address)");
        expectRefused("see www.example.com", 1, "write [text](address)");
        expectRefused("to me@example.com", 1, "needs `code` around it");
        expectRefused("a&nbsp;b", 1, "write the character itself");
        expectRefused("~~a~~", 1, "struck text");
        expectRefused("a ~b~", 1, "struck text");
        expectRefused("_a_", 1, "italic text is written *text*");
        expectRefused("a\n[^1]", 2, "footnotes");
        expectRefused("[a][b]", 1, "a link is written");
        expectRefused("[a]", 1, "write \\[");
        expectRefused("[a", 1, "\"[\" is never closed");
        expectRefused("[](a.md)", 1, "a link is written");
        expectRefused("[a](b.md \"title\")", 1, "without spaces, parentheses or a title");
        expectRefused("[a [b](c)](d)", 1, "a link cannot hold another [");
        expectRefused("a  \nb", 1, "start a new paragraph");
        expectRefused("a\\\nb", 1, "start a new paragraph");
        expectRefused("text ![a](b.png)", 1, "an image stands alone");
        expectRefused("![a](b.png)\ntext", 1, "an image stands alone");
        expectRefused("![](b.png)", 1, "![what it shows](path)");
    });

    test("bold and italic text that GitHub would leave as stars", () => {
        expectRefused("***a***", 1, "cannot be combined");
        expectRefused("**a *b* c**", 1, "cannot be combined");
        expectRefused("**a `b`**", 1, "code cannot be bold");
        expectRefused("a\n**b", 2, "\"**\" is never closed");
        expectRefused("**Note:**text", 1, "put no space before it, and a space or punctuation after it");
        expectRefused("a* b", 1, "starts nothing here");
        expectRefused("`a", 1, "\"`\" is never closed");
        expectRefused("``a`", 1, "\"``\" is never closed");
    });
});
