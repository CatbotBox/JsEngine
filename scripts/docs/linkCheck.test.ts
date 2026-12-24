import {describe, expect, test} from "../../src/engine/testing/harness";
import {readDocsContent} from "./docsPages";
import {docsProblems} from "./linkCheck";
import {withDocs} from "./testing/docsFixture";

function problemsOfPageOne(text: string): readonly string[] {
    let problems: readonly string[] = [];
    withDocs({"docs/start/one.md": text, "docs/start/stray.md": "# Stray", "docs/plans/secret.md": "# Secret", "docs/plans/secret.png": ""}, ({docsFolder}) => {
        problems = docsProblems(readDocsContent(docsFolder));
    });
    return problems;
}

describe("link check", () => {
    test("shown pages, their headings, repository files with lines, pictures and web addresses pass", () => {
        expect(problemsOfPageOne([
            "# One",
            "[a](../guides/two.md) [b](../guides/two.md#deep-part) [c](#one) [d](one.md#one) [e](../README.md)",
            "[f](../../README.md) [g](../examples/counter/scripts/counter.ts#L3-L5) [h](../examples/counter) [i](https://example.com/a?b#c)",
            "",
            "![A counter](counter.png)",
            "",
            "- [![Linked](counter.png)](../guides/two.md)",
        ].join("\n"))).toEqual([]);
    });

    test("every other link is a problem of its page, also in tables, lists and quotes", () => {
        const problemOf = (link: string) => problemsOfPageOne(`# One\n\n[a](${link})`)[0];
        expect(problemOf("stray.md")).toBe("start/one.md: stray.md is not a page that is shown");
        expect(problemOf("later.md")).toBe("start/one.md: later.md is not a page that is shown");
        expect(problemOf("../plans/secret.md")).toBe("start/one.md: ../plans/secret.md is not a page that is shown");
        expect(problemOf("../../docs/plans")).toBe("start/one.md: ../../docs/plans is private");
        expect(problemOf("../guides/two.md#none")).toBe("start/one.md: ../guides/two.md#none names no heading of guides/two.md");
        expect(problemOf("#none")).toBe("start/one.md: #none names no heading of start/one.md");
        expect(problemOf("../../none.ts")).toBe("start/one.md: ../../none.ts does not exist");
        expect(problemOf("../../../..")).toBe("start/one.md: ../../../.. leaves the repository");
        expect(problemOf("../../README.md#part")).toBe("start/one.md: ../../README.md#part may only name a line of the file, as #L10");
        expect(problemOf("/start/one.md")).toBe("start/one.md: /start/one.md is neither a relative path nor an http address");
        expect(problemOf("mailto:a")).toBe("start/one.md: mailto:a is neither a relative path nor an http address");
        expect(problemOf("https://")).toBe("start/one.md: https:// is not a web address");
        expect(problemsOfPageOne("| a |\n|---|\n| [a](x.md) |\n\n> - [b](y.md)").length).toBe(2);
    });

    test("pictures are public files below the documentation", () => {
        for (const path of ["none.png", "one.md", "../plans/secret.png", "https://example.com/a.png", "../../a.png"]) {
            expect(problemsOfPageOne(`![A](${path})`)).toEqual([`start/one.md: the image ${path} is not a public picture file below the documentation folder`]);
        }
    });

    test("the documentation itself has no problems", () => {
        expect(docsProblems(readDocsContent())).toEqual([]);
    });
});
