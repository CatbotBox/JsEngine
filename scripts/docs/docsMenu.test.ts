import {symlinkSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../../src/engine/testing/harness";
import {MENU_FILE, readDocsMenu, shownPages} from "./docsMenu";
import {INDEX_PAGE, readDocsPage} from "./docsPages";
import {menuText, shownFixturePage, withDocs} from "./testing/docsFixture";
import type {FixturePage} from "./testing/docsFixture";

function expectMenuRefused(pages: readonly FixturePage[], problem: string): void {
    withDocs({[`docs/${MENU_FILE}`]: menuText([{title: "Start", pages}])}, ({docsFolder}) => {
        expect(() => readDocsMenu(docsFolder)).toThrow(problem);
    });
}

describe("docs menu", () => {
    test("pages without a text and sections without shown pages are left out", () => {
        withDocs({}, ({docsFolder}) => {
            expect(readDocsMenu(docsFolder).sections).toEqual([
                {title: "Start", pages: [{address: "start/one", title: "Page one", file: "start/one.md"}]},
                {title: "Guides", pages: [{address: "guides/two", title: "Page <two>", file: "guides/two.md"}]},
            ]);
        });
    });

    test("addresses are unique, also those of pages for later, and equal the path of their file", () => {
        expectMenuRefused([shownFixturePage("start/one", "One"), {address: "start/one", title: "Later", text: null}], "start/one is listed twice");
        expectMenuRefused([{address: "start/one", title: "One", text: {path: "guides/two.md"}}], "its file is start/one.md");
        expectMenuRefused([shownFixturePage("Start/One", "One")], "is not made of small letters");
        expectMenuRefused([shownFixturePage("start/none", "None")], "start/none.md, which does not exist");
        expectMenuRefused([shownFixturePage("start/one", " ")], "start/one needs a title");
    });

    test("no page comes from outside the documentation or from the private folder", () => {
        expectMenuRefused([shownFixturePage("plans/secret", "Secret")], "private or outside");
        expectMenuRefused([{address: "start/one", title: "One", text: {path: "../README.md"}}], "private or outside");
        expectMenuRefused([{address: "start/one", title: "One", text: {path: "start/../plans/secret.md"}}], "private or outside");
        withDocs({"docs/plans/secret.md": "# Secret", [`docs/${MENU_FILE}`]: menuText([{title: "Start", pages: [shownFixturePage("start/link", "Link")]}])}, ({docsFolder}) => {
            symlinkSync(join(docsFolder, "plans", "secret.md"), join(docsFolder, "start", "link.md"));
            expect(() => readDocsMenu(docsFolder)).toThrow("private or outside");
        });
    });

    test("the documentation's README lists exactly the shown pages, in order and with their titles", () => {
        const menu = readDocsMenu();
        const {blocks} = readDocsPage(menu.docsFolder, INDEX_PAGE);
        const entries = blocks.flatMap(block => block.kind === "list" ? block.items : []).map(([entry]) => {
            const link = entry.kind === "paragraph" ? entry.spans[0] : undefined;
            return `${link?.link}: ${link?.text}`;
        });
        expect(entries).toEqual(shownPages(menu).map(page => `${page.file}: ${page.title}`));
        expect(blocks.flatMap(block => block.kind === "heading" && block.level > 1 ? block.spans.map(span => span.text) : [])).toEqual(menu.sections.map(section => section.title));
    });
});
