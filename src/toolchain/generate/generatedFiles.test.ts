import {describe, expect, test} from "../../engine/testing/harness";
import {sameTextAcrossLineBreaks} from "./generatedFiles";

describe("comparing a generated file with what the generator writes", () => {
    test("a file checked out with LF line breaks matches the CRLF source the generator writes", () => {
        expect(sameTextAcrossLineBreaks("export {};\nconst a = 1;\n", "export {};\r\nconst a = 1;\r\n")).toBe(true);
    });

    test("a file whose text differs does not match, whatever its line breaks", () => {
        expect(sameTextAcrossLineBreaks("export {};\nconst a = 2;\n", "export {};\r\nconst a = 1;\r\n")).toBe(false);
    });
});
