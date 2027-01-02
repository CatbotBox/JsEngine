import {describe, expect, test} from "../../testing/harness";
import {storeCodePoints} from "../text/codePoints";
import {CodeLayout} from "./codeLayout";
import {CodeTokenKind} from "./codeTokens";
import {TYPESCRIPT_LANGUAGE} from "./typeScriptLanguage";

function tokensOn(line: number, text: string, layout: CodeLayout = new CodeLayout()): string[] {
    const codePoints: number[] = [], found: string[] = [];
    storeCodePoints(text, codePoints);
    layout.follow(text, codePoints, TYPESCRIPT_LANGUAGE);
    layout.tokensOf(line, (start, end, kind) => {
        if (kind !== CodeTokenKind.Plain && kind !== CodeTokenKind.Mark) found.push(`${kind}:${String.fromCodePoint(...codePoints.slice(start, end))}`);
    });
    return found;
}

describe("the colours of TypeScript", () => {
    test("keywords, types, numbers, texts and comments are told apart", () => {
        expect(tokensOn(0, "const a: Player = 0x1f; // rest")).toEqual([`${CodeTokenKind.Keyword}:const`, `${CodeTokenKind.Type}:Player`, `${CodeTokenKind.Number}:0x1f`, `${CodeTokenKind.Comment}:// rest`]);
        expect(tokensOn(0, "x = \"a // b\"")).toEqual([`${CodeTokenKind.Text}:"a // b"`]);
    });

    test("a comment over several lines goes on until it ends", () => {
        const text = "/* one\ntwo\nthree */ let a;";
        expect(tokensOn(1, text)).toEqual([`${CodeTokenKind.Comment}:two`]);
        expect(tokensOn(2, text)).toEqual([`${CodeTokenKind.Comment}:three */`, `${CodeTokenKind.Keyword}:let`]);
    });

    test("code inside a template text is code again, over lines too", () => {
        const text = "`a ${\n  new Map()\n} b`; let c;";
        expect(tokensOn(1, text)[0]).toBe(`${CodeTokenKind.Keyword}:new`);
        expect(tokensOn(2, text).slice(-2)).toEqual([`${CodeTokenKind.Text}: b\``, `${CodeTokenKind.Keyword}:let`]);
    });

    test("a slash divides after a value and starts a pattern otherwise", () => {
        expect(tokensOn(0, "a / 2 / 3")).toEqual([`${CodeTokenKind.Number}:2`, `${CodeTokenKind.Number}:3`]);
        expect(tokensOn(0, "x = /\"/g; let b")).toEqual([`${CodeTokenKind.Text}:/"/g`, `${CodeTokenKind.Keyword}:let`]);
    });

    test("a comment opened above changes the lines below when the text changes", () => {
        const layout = new CodeLayout();
        expect(tokensOn(1, "a\nlet b", layout)).toEqual([`${CodeTokenKind.Keyword}:let`]);
        expect(tokensOn(1, "/*\nlet b", layout)).toEqual([`${CodeTokenKind.Comment}:let b`]);
        expect(tokensOn(1, "a\nlet b", layout)).toEqual([`${CodeTokenKind.Keyword}:let`]);
    });
});
