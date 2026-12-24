import {readFileSync} from "fs";
import {join} from "path";
import {parseMarkdown} from "../../src/engine/markdown";
import type {MarkdownBlock, MarkdownSpan} from "../../src/engine/markdown";
import {readDocsMenu, shownPages} from "./docsMenu";
import type {DocsMenu, DocsMenuPage} from "./docsMenu";

export const INDEX_PAGE: DocsMenuPage = {address: "index", title: "JsEngine documentation", file: "README.md"};

export interface DocsPage extends DocsMenuPage {
    readonly blocks: readonly MarkdownBlock[];
}

export interface DocsContent {
    readonly menu: DocsMenu;
    readonly index: DocsPage;
    readonly pages: readonly DocsPage[];
}

export function readDocsPage(docsFolder: string, page: DocsMenuPage): DocsPage {
    const source = readFileSync(join(docsFolder, page.file), "utf8");
    try {
        return {...page, blocks: parseMarkdown(source)};
    } catch (error) {
        throw new Error(`${page.file}: ${(error as Error).message}`, {cause: error});
    }
}

export function readDocsContent(docsFolder?: string): DocsContent {
    const menu = readDocsMenu(docsFolder);
    return {
        menu,
        index: readDocsPage(menu.docsFolder, INDEX_PAGE),
        pages: shownPages(menu).map(page => readDocsPage(menu.docsFolder, page)),
    };
}

export function everyPage({index, pages}: DocsContent): readonly DocsPage[] {
    return [index, ...pages];
}

export function withInnerBlocks(blocks: readonly MarkdownBlock[]): readonly MarkdownBlock[] {
    return blocks.flatMap(block => {
        if (block.kind === "quote") return [block, ...withInnerBlocks(block.blocks)];
        if (block.kind === "list") return [block, ...block.items.flatMap(withInnerBlocks)];
        return [block];
    });
}

export function ownSpansOf(block: MarkdownBlock): readonly MarkdownSpan[] {
    if (block.kind === "heading" || block.kind === "paragraph") return block.spans;
    return block.kind === "table" ? [...block.header, ...block.rows.flat()].flat() : [];
}
