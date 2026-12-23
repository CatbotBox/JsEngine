import {describe, expect, test} from "../../testing/harness";
import {Dice} from "../../testing/dice";
import {FAKE_TEXT_METRICS, FAKE_TWO_FACE_METRICS, HEADING_ADVANCE, NARROW_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import {measureTextExtent} from "../text/textColumns";
import {wrapTextLines} from "../text/wrapTextLines";
import {RichTextFlow} from "./richTextFlow";
import type {UiRichTextSpan} from "./uiRichTextSpan";

const SEED = 7;
const RANDOM_TEXTS = 200;
const MAX_WORDS = 12;
const MAX_WORD_LENGTH = 9;
const MAX_WIDTH = 14;

function linesOf(flow: RichTextFlow, widthUnits: number, metrics: UiTextMetrics = COLUMN_METRICS): string[] {
    flow.breakAt(widthUnits, metrics);
    return Array.from({length: flow.lineCount}, (_, row) => String.fromCodePoint(...flow.codePoints.slice(flow.lineStart(row), flow.lineEnd(row))));
}

function prose(text: string, fields: Partial<UiRichTextSpan> = {}): UiRichTextSpan {
    return {text, ...fields};
}

function code(text: string): UiRichTextSpan {
    return {text, font: "code"};
}

function heading(text: string): UiRichTextSpan {
    return {text, font: "heading"};
}

describe("rich text flow", () => {
    test("one prose span breaks into the lines a plain text breaks into, for any text, split and width", () => {
        const dice = new Dice(SEED);
        for (let round = 0; round < RANDOM_TEXTS; round++) {
            const words = Array.from({length: dice.below(MAX_WORDS)}, () => "aiW"[dice.below(3)].repeat(1 + dice.below(MAX_WORD_LENGTH)) + ["", " ", "  ", "\n"][dice.below(4)]);
            const text = words.join(""), cut = dice.below(text.length + 1), width = 1 + dice.below(MAX_WIDTH);
            const flow = new RichTextFlow([prose(text.slice(0, cut)), prose(text.slice(cut))], "word");
            expect(linesOf(flow, width, FAKE_TEXT_METRICS)).toEqual(wrapTextLines(text, width, FAKE_TEXT_METRICS));
            const unwrapped = new RichTextFlow([prose(text.slice(0, cut)), prose(text.slice(cut))], "none");
            expect(unwrapped.extentWith(FAKE_TEXT_METRICS)).toEqual(measureTextExtent(text, FAKE_TEXT_METRICS));
        }
    });

    test("a word made of two spans moves to the next line whole, and a word longer than the line breaks inside", () => {
        expect(linesOf(new RichTextFlow([prose("the "), code("UiText"), prose("s are")], "word"), 10)).toEqual(["the", "UiTexts", "are"]);
        expect(linesOf(new RichTextFlow([prose("a "), code("abcd"), prose("efgh i")], "word"), 5)).toEqual(["a", "abcde", "fgh i"]);
    });

    test("code spans take whole columns and prose spans the font's advances", () => {
        expect(new RichTextFlow([prose("iW"), code("iW")], "word").extentWith(FAKE_TEXT_METRICS).widthUnits).toBe(NARROW_ADVANCE + WIDE_ADVANCE + 2);
    });

    test("heading spans take the heading face's advances and break by them, and collapse spaces like prose", () => {
        expect(new RichTextFlow([prose("iW"), heading("iW")], "word").extentWith(FAKE_TWO_FACE_METRICS).widthUnits).toBe(NARROW_ADVANCE + WIDE_ADVANCE + 2 * HEADING_ADVANCE);
        expect(linesOf(new RichTextFlow([heading("ab   cd")], "word"), 5 * HEADING_ADVANCE, FAKE_TWO_FACE_METRICS)).toEqual(["ab cd"]);
        expect(linesOf(new RichTextFlow([heading("ab cd")], "word"), 4 * HEADING_ADVANCE, FAKE_TWO_FACE_METRICS)).toEqual(["ab", "cd"]);
        expect(linesOf(new RichTextFlow([prose("ab cd")], "word"), 4 * HEADING_ADVANCE, FAKE_TWO_FACE_METRICS)).toEqual(["ab cd"]);
    });

    test("in whole columns or one face, a heading measures and breaks like prose", () => {
        for (const metrics of [COLUMN_METRICS, FAKE_TEXT_METRICS]) {
            const [asHeading, asProse] = [heading("WiW a  title"), prose("WiW a  title")].map(span => new RichTextFlow([span], "word"));
            expect(linesOf(asHeading, 4, metrics)).toEqual(linesOf(asProse, 4, metrics));
            expect(asHeading.extentWith(metrics)).toEqual(asProse.extentWith(metrics));
        }
    });

    test("spaces in code spans stay, and unwrapped text keeps every space and line", () => {
        expect(linesOf(new RichTextFlow([prose("see   "), code("a  b")], "word"), 20)).toEqual(["see a  b"]);
        expect(linesOf(new RichTextFlow([code("if x:\n    y  z ")], "none"), 3)).toEqual(["if x:", "    y  z "]);
        expect(linesOf(new RichTextFlow([], "word"), 3)).toEqual([""]);
    });

    test("a link of neighbouring spans is one link with an area on each of its lines", () => {
        const flow = new RichTextFlow([prose("see "), prose("the ", {link: "a"}), {...code("guide"), link: "a"}, prose(", or "), prose("b", {link: "b"})], "word");
        flow.breakAt(9, COLUMN_METRICS);
        expect(flow.links).toEqual([{link: "a", spanIndex: 1}, {link: "b", spanIndex: 4}]);
        expect(flow.linkAreas()).toEqual([
            {linkIndex: 0, row: 0, x: 4, width: 3},
            {linkIndex: 0, row: 1, x: 0, width: 5},
            {linkIndex: 1, row: 2, x: 0, width: 1},
        ]);
    });

    test("breaking again at the same width keeps the lines, another width or metrics breaks anew", () => {
        const flow = new RichTextFlow([prose("aa bb")], "word");
        flow.breakAt(3, COLUMN_METRICS);
        const broken = flow.breakCount;
        flow.breakAt(3, COLUMN_METRICS);
        expect(flow.breakCount).toBe(broken);
        expect(flow.lineCountAt(5, COLUMN_METRICS)).toBe(1);
        expect(flow.lineCountAt(5, FAKE_TEXT_METRICS)).toBe(1);
        expect(flow.breakCount).toBe(broken + 2);
    });
});
