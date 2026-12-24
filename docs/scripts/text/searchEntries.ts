import {markdownText} from "@jsengine/engine/markdown";
import type {MarkdownBlock} from "@jsengine/engine/markdown";
import type {SearchEntry} from "./pageSearch";

const WHITESPACE_RUN = /\s+/g;

export interface SearchablePage {
    readonly address: string;
    readonly title: string;
    readonly blocks: readonly MarkdownBlock[];
}

function blockText(block: MarkdownBlock): string {
    switch (block.kind) {
        case "heading":
        case "paragraph": return markdownText(block.spans);
        case "code": return block.text;
        case "list": return block.items.flat().map(blockText).join(" ");
        case "table": return [block.header, ...block.rows].flat().map(markdownText).join(" ");
        case "quote": return block.blocks.map(blockText).join(" ");
        case "image": return block.alt;
        case "comment":
        case "rule": return "";
    }
}

export function searchEntriesOf({address, title, blocks}: SearchablePage): readonly SearchEntry[] {
    const sections = [{heading: "", id: "", texts: [] as string[]}];
    for (const block of blocks) {
        if (block.kind !== "heading") sections[sections.length - 1].texts.push(blockText(block));
        else if (block.level > 1) sections.push({heading: blockText(block), id: block.id, texts: []});
    }
    return sections.map(({heading, id, texts}) => ({address, title, heading, id, text: texts.join(" ").replace(WHITESPACE_RUN, " ").trim()}));
}
