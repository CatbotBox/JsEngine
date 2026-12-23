import {readFileSync} from "fs";
import {join} from "path";
import {markdownText} from "../../src/engine/markdown";
import type {MarkdownBlock, MarkdownHeading, MarkdownImage, MarkdownSpan} from "../../src/engine/markdown";
import {colouredCode} from "../../docs/scripts/text/codeColours";
import {exampleMarkerOf} from "../../docs/scripts/text/exampleMarker";
import {liveSpansOf} from "../../docs/scripts/text/liveSentence";
import type {LiveSpan} from "../../docs/scripts/text/liveSentence";
import {INDEX_PAGE} from "./docsPages";
import type {DocsContent, DocsPage} from "./docsPages";
import {DocsLinks} from "./linkCheck";
import {pngSize} from "./pngSize";

export const HTML_SUFFIX = ".html";
export const STYLE_FILE = "site.css";
export const SCRIPT_FILE = "site.js";

const YELLOW_BLOCK_ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 2 2'%3E%3Cpath fill='%23ffcf3a' d='M.5 0h1v2h-1z'/%3E%3C/svg%3E";
const SITE_NAME = "JsEngine";
const MENU_HEADING_LEVELS: readonly number[] = [2, 3];
const DESCRIPTION_CHARACTERS = 160;
const HTML_CHARACTERS = /[&<>"]/g;
const HTML_ENTITIES: Readonly<Record<string, string>> = {"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;"};
const TAG_BY_SPAN_KIND = {strong: "strong", emphasis: "em", code: "code"} as const;

export interface SiteOptions {
    readonly interactiveFolderName: string;
    readonly repositoryUrl: string;
}

function escaped(text: string): string {
    return text.replace(HTML_CHARACTERS, character => HTML_ENTITIES[character]);
}

function spanHtml({kind, text}: LiveSpan): string {
    if (kind === "comment") return "";
    return kind === "text" || kind === "value" || kind === "press" ? escaped(text) : `<${TAG_BY_SPAN_KIND[kind]}>${escaped(text)}</${TAG_BY_SPAN_KIND[kind]}>`;
}

function linkOf(span: LiveSpan): string | undefined {
    return "link" in span ? span.link : undefined;
}

function menuHeadings(page: DocsPage): readonly MarkdownHeading[] {
    return page.blocks.filter(block => block.kind === "heading").filter(heading => MENU_HEADING_LEVELS.includes(heading.level));
}

function descriptionOf(page: DocsPage): string {
    const paragraph = page.blocks.find(block => block.kind === "paragraph");
    const text = paragraph === undefined ? page.title : markdownText(paragraph.spans);
    return text.length <= DESCRIPTION_CHARACTERS ? text : `${text.slice(0, text.lastIndexOf(" ", DESCRIPTION_CHARACTERS))}…`;
}

export interface RenderedPage {
    readonly html: string;
    readonly imageFiles: readonly string[];
}

export class SitePages {
    private readonly _links: DocsLinks;

    public constructor(private readonly content: DocsContent, private readonly options: SiteOptions) {
        this._links = new DocsLinks(content);
    }

    public rendered(page: DocsPage): RenderedPage {
        return new PageHtml(page, this.content, this._links, this.options).rendered();
    }
}

class PageHtml {
    private readonly _root: string;
    private readonly _isIndex: boolean;
    private readonly _imageFiles = new Set<string>();
    private _headingId = "";

    public constructor(private readonly page: DocsPage, private readonly content: DocsContent, private readonly links: DocsLinks, private readonly options: SiteOptions) {
        this._root = "../".repeat(page.address.split("/").length - 1);
        this._isIndex = page.address === INDEX_PAGE.address;
    }

    public rendered(): RenderedPage {
        const html = this.document();
        return {html, imageFiles: [...this._imageFiles]};
    }

    private document(): string {
        const {page} = this;
        const documentTitle = this._isIndex ? page.title : `${page.title} - ${SITE_NAME} documentation`;
        return `<!DOCTYPE html>
<html lang="en" data-root="${this._root}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(documentTitle)}</title>
<meta name="description" content="${escaped(descriptionOf(page))}">
<link rel="stylesheet" href="${this._root}${STYLE_FILE}">
<link rel="icon" href="${YELLOW_BLOCK_ICON}">
<script src="${this._root}${SCRIPT_FILE}"></script>
</head>
<body>
<a class="skip" href="#text">Skip to the text</a>
${this.top()}
${this.menu()}
<main id="text" tabindex="-1">
<article>
${this.article()}
</article>
${this.neighbours()}
</main>
${this.headings()}
</body>
</html>
`;
    }

    private top(): string {
        return `<header class="top">
<a class="name" href="${this.addressOfPage(INDEX_PAGE.address)}">${SITE_NAME}</a>
<div id="search-box" role="search" data-needs-script hidden>
<input id="search" type="search" placeholder="Search ( / )" aria-label="Search the documentation" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="results" aria-autocomplete="list">
<ul id="results" role="listbox" aria-label="Search results" hidden></ul>
<div id="search-status" role="status"></div>
</div>
<button id="theme" type="button" data-needs-script hidden></button>
<button id="menu-button" type="button" aria-expanded="false" aria-controls="menu" data-needs-script hidden>Menu</button>
</header>`;
    }

    private menu(): string {
        const sections = this.content.menu.sections.map(({title, pages}) => {
            const entries = pages.map(entry => {
                const mark = entry.address === this.page.address ? " aria-current=\"page\"" : "";
                return `<li><a href="${this.addressOfPage(entry.address)}"${mark}>${escaped(entry.title)}</a></li>`;
            });
            return `<h2>${escaped(title)}</h2>\n<ul>\n${entries.join("\n")}\n</ul>`;
        });
        return `<nav id="menu" aria-label="Documentation">\n${sections.join("\n")}\n</nav>`;
    }

    private headings(): string {
        const headings = menuHeadings(this.page);
        if (headings.length === 0) return "";
        const entries = headings.map(({level, id, spans}) => {
            const depth = level === MENU_HEADING_LEVELS[0] ? "" : " class=\"deeper\"";
            return `<li${depth}><a href="#${encodeURIComponent(id)}">${escaped(markdownText(spans))}</a></li>`;
        });
        return `<nav class="headings" aria-labelledby="headings-title">\n<h2 id="headings-title">On this page</h2>\n<ul>\n${entries.join("\n")}\n</ul>\n</nav>`;
    }

    private article(): string {
        const {blocks} = this.page;
        const titleCount = blocks[0]?.kind === "heading" ? 1 : 0;
        const twin = `<p class="twin"><a href="${this.twinAddress()}">Open the interactive version</a></p>`;
        return [this.blocksHtml(blocks.slice(0, titleCount)), twin, this.blocksHtml(blocks.slice(titleCount))].filter(html => html !== "").join("\n");
    }

    private neighbours(): string {
        const {pages} = this.content;
        const index = pages.indexOf(this.page);
        const link = (neighbour: DocsPage | undefined, relation: "prev" | "next", label: string) => neighbour === undefined
            ? ""
            : `<a class="${relation}" rel="${relation}" href="${this.addressOfPage(neighbour.address)}"><span>${label}</span>${escaped(neighbour.title)}</a>\n`;
        const links = link(pages[index - 1], "prev", "Previous") + link(pages[index + 1], "next", "Next");
        return links === "" ? "" : `<nav class="neighbours" aria-label="Previous and next page">\n${links}</nav>`;
    }

    private twinAddress(headingId: string = ""): string {
        const folder = `${this._root}${this.options.interactiveFolderName}/`;
        const heading = headingId === "" ? "" : `&heading=${encodeURIComponent(headingId)}`;
        return escaped(this._isIndex ? folder : `${folder}?page=${this.page.address}${heading}`);
    }

    private addressOfPage(address: string): string {
        return `${this._root}${address}${HTML_SUFFIX}`;
    }

    private addressOfLink(link: string): string {
        const target = this.links.targetOf(this.page, link);
        switch (target.kind) {
            case "problem": throw new Error(`${this.page.file}: ${target.problem}`);
            case "web": return target.url;
            case "repository": {
                const anchor = target.anchor === "" ? "" : `#${target.anchor}`;
                return encodeURI(`${this.options.repositoryUrl}/${target.isFolder ? "tree" : "blob"}/HEAD/${target.path}`) + anchor;
            }
            case "page": {
                const anchor = target.anchor === "" ? "" : `#${encodeURIComponent(target.anchor)}`;
                return target.address === this.page.address && anchor !== "" ? anchor : this.addressOfPage(target.address) + anchor;
            }
        }
    }

    private spansHtml(markdownSpans: readonly MarkdownSpan[]): string {
        const spans = liveSpansOf(markdownSpans);
        let html = "";
        for (let index = 0; index < spans.length;) {
            const link = linkOf(spans[index]);
            const end = spans.findIndex((span, at) => at > index && linkOf(span) !== link);
            const together = spans.slice(index, end < 0 ? spans.length : end);
            const inner = together.map(spanHtml).join("");
            html += link === undefined ? inner : `<a href="${escaped(this.addressOfLink(link))}">${inner}</a>`;
            index += together.length;
        }
        return html;
    }

    private blocksHtml(blocks: readonly MarkdownBlock[]): string {
        return blocks.map((block, index) => this.blockHtml(block, blocks[index - 1])).filter(html => html !== "").join("\n");
    }

    private blockHtml(block: MarkdownBlock, previous: MarkdownBlock | undefined): string {
        switch (block.kind) {
            case "heading": {
                this._headingId = block.level === 1 ? "" : block.id;
                return `<h${block.level} id="${escaped(block.id)}">${this.spansHtml(block.spans)}</h${block.level}>`;
            }
            case "paragraph": return `<p>${this.spansHtml(block.spans)}</p>`;
            case "code": return this.codeHtml(block.language, block.text);
            case "list": {
                const tag = block.ordered ? "ol" : "ul";
                return `<${tag}>\n${block.items.map(item => `<li>${this.listItemHtml(item)}</li>`).join("\n")}\n</${tag}>`;
            }
            case "table": return this.tableHtml(block.header, block.rows);
            case "quote": return `<blockquote>\n${this.blocksHtml(block.blocks)}\n</blockquote>`;
            case "image": return this.imageHtml(block, previous?.kind === "comment" && exampleMarkerOf(previous.text) !== undefined);
            case "comment": return "";
            case "rule": return "<hr>";
        }
    }

    private listItemHtml(item: readonly MarkdownBlock[]): string {
        const [first, ...others] = item;
        const isOneParagraph = first.kind === "paragraph" && !others.some(block => block.kind === "paragraph");
        if (!isOneParagraph) return this.blocksHtml(item);
        return [this.spansHtml(first.spans), this.blocksHtml(others)].filter(html => html !== "").join("\n");
    }

    private codeHtml(language: string, text: string): string {
        const code = colouredCode(language, text).map(piece => piece.colour === undefined ? escaped(piece.text) : `<span class="${piece.colour}">${escaped(piece.text)}</span>`);
        return `<div class="code"><pre><code>${code.join("")}</code></pre></div>`;
    }

    private tableHtml(header: readonly (readonly MarkdownSpan[])[], rows: readonly (readonly (readonly MarkdownSpan[])[])[]): string {
        const headerCells = header.map(cell => `<th scope="col">${this.spansHtml(cell)}</th>`).join("");
        const bodyRows = rows.map(row => `<tr>${row.map(cell => `<td>${this.spansHtml(cell)}</td>`).join("")}</tr>`);
        return `<div class="table"><table>\n<thead><tr>${headerCells}</tr></thead>\n<tbody>\n${bodyRows.join("\n")}\n</tbody>\n</table></div>`;
    }

    private imageHtml({alt, path, link}: MarkdownImage, showsExample: boolean): string {
        const file = this.links.imageFileOf(this.page, path);
        if (file === undefined) throw new Error(`${this.page.file}: the image ${path} does not exist`);
        this._imageFiles.add(file);
        const size = pngSize(readFileSync(join(this.content.menu.docsFolder, file)));
        const dimensions = size === undefined ? "" : ` width="${size.widthPx}" height="${size.heightPx}"`;
        const image = `<img src="${escaped(encodeURI(this._root + file))}" alt="${escaped(alt)}"${dimensions}>`;
        if (showsExample) return `<figure><a href="${this.twinAddress(this._headingId)}">${image}<span>Play with this example</span></a></figure>`;
        return `<figure>${link === undefined ? image : `<a href="${escaped(this.addressOfLink(link))}">${image}</a>`}</figure>`;
    }
}
