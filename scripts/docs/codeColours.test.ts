import {describe, expect, test} from "../../src/engine/testing/harness";
import {colouredCode} from "../../docs/scripts/text/codeColours";
import type {CodeColour} from "../../docs/scripts/text/codeColours";

function textsOf(language: string, code: string, colour: CodeColour): string[] {
    return colouredCode(language, code).filter(piece => piece.colour === colour).map(piece => piece.text);
}

describe("code colours", () => {
    test("TypeScript has comments, strings, keywords and numbers, and leaves names alone", () => {
        const code = "import {a} from \"b\"; // \"no\"\nconst x1 = map.get('it\\'s') + 0xff_00 / 2.5e3; /* return\n1 */\nreturn `a ${b} \\``;";
        expect(textsOf("ts", code, "comment")).toEqual(["// \"no\"", "/* return\n1 */"]);
        expect(textsOf("ts", code, "string")).toEqual(["\"b\"", "'it\\'s'", "`a ${b} \\``"]);
        expect(textsOf("ts", code, "keyword")).toEqual(["import", "from", "const", "return"]);
        expect(textsOf("ts", code, "number")).toEqual(["0xff_00", "2.5e3"]);
        expect(textsOf("ts", "const p = /[/\"]\\/(a)/g; f(\"x\");", "string")).toEqual(["/[/\"]\\/(a)/g", "\"x\""]);
    });

    test("JSON tells keys from values", () => {
        expect(textsOf("json", "{\"a\": \"b\", \"c\": [-1.5, true, null]}", "string")).toEqual(["\"b\""]);
        expect(textsOf("json", "{\"a\": \"b\", \"c\": [-1.5, true, null]}", "keyword")).toEqual(["true", "null"]);
        expect(textsOf("json", "{\"a\": \"b\", \"c\": [-1.5, true, null]}", "number")).toEqual(["-1.5"]);
    });

    test("shell commands have comments and strings", () => {
        expect(textsOf("sh", "bun run x#y 'a' # note\n# line", "comment")).toEqual(["# note", "# line"]);
        expect(textsOf("sh", "bun run x#y 'a' # note", "string")).toEqual(["'a'"]);
    });

    test("no text is lost, and other languages stay plain", () => {
        const code = "let \u{1f411} = \"unfinished\n'` /* 12px";
        for (const language of ["ts", "json", "sh", "wgsl"]) expect(colouredCode(language, code).map(piece => piece.text).join("")).toBe(code);
        expect(colouredCode("wgsl", "let a = 1;")).toEqual([{text: "let a = 1;"}]);
        expect(colouredCode("ts", "")).toEqual([]);
    });
});
