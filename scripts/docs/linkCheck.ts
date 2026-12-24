import {existsSync, statSync} from "fs";
import {dirname, extname, join} from "path";
import {isPublicDocsFile, isPublicDocsPath, pathInside} from "./docsFiles";
import {PAGE_FILE_SUFFIX} from "./docsMenu";
import {everyPage, ownSpansOf, withInnerBlocks} from "./docsPages";
import type {DocsContent, DocsPage} from "./docsPages";
import {markerProblems} from "./pageMarkers";

const WEB_ADDRESS = /^https?:\/\//;
const OTHER_SCHEME = /^(?:[a-z][a-z0-9+.-]*:|\/)/i;
const LINE_ANCHOR = /^L\d+(?:-L\d+)?$/;
const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);

export type LinkTarget =
    | {readonly kind: "page", readonly address: string, readonly anchor: string}
    | {readonly kind: "web", readonly url: string}
    | {readonly kind: "repository", readonly path: string, readonly isFolder: boolean, readonly anchor: string}
    | {readonly kind: "problem", readonly problem: string};

function problem(text: string): LinkTarget {
    return {kind: "problem", problem: text};
}

function webTarget(link: string): LinkTarget {
    return URL.canParse(link) ? {kind: "web", url: link} : problem(`${link} is not a web address`);
}

function repositoryTarget(docsFolder: string, full: string, link: string, anchor: string): LinkTarget {
    const path = pathInside(dirname(docsFolder), full);
    if (path === undefined) return problem(`${link} leaves the repository`);
    const inDocs = pathInside(docsFolder, full);
    if (inDocs !== undefined && !isPublicDocsPath(docsFolder, inDocs)) return problem(`${link} is private`);
    if (!existsSync(full)) return problem(`${link} does not exist`);
    if (anchor !== "" && !LINE_ANCHOR.test(anchor)) return problem(`${link} may only name a line of the file, as #L10`);
    return {kind: "repository", path, isFolder: statSync(full).isDirectory(), anchor};
}

export class DocsLinks {
    private readonly _pagesByFile: ReadonlyMap<string, DocsPage>;
    private readonly _headingIdsByFile: ReadonlyMap<string, ReadonlySet<string>>;

    public constructor(private readonly content: DocsContent) {
        const pages = everyPage(content);
        this._pagesByFile = new Map(pages.map(page => [page.file, page]));
        this._headingIdsByFile = new Map(pages.map(page => [page.file, new Set(page.blocks.flatMap(block => block.kind === "heading" ? [block.id] : []))]));
    }

    public targetOf(page: DocsPage, link: string): LinkTarget {
        if (WEB_ADDRESS.test(link)) return webTarget(link);
        if (OTHER_SCHEME.test(link)) return problem(`${link} is neither a relative path nor an http address`);
        const [path, ...anchors] = link.split("#");
        const anchor = anchors.join("#");
        const {docsFolder} = this.content.menu;
        const full = path === "" ? join(docsFolder, page.file) : join(docsFolder, dirname(page.file), path);
        const inDocs = pathInside(docsFolder, full);
        const isDocsText = inDocs !== undefined && extname(inDocs) === PAGE_FILE_SUFFIX;
        return isDocsText ? this.pageTarget(inDocs, link, anchor) : repositoryTarget(docsFolder, full, link, anchor);
    }

    public imageFileOf(page: DocsPage, path: string): string | undefined {
        const {docsFolder} = this.content.menu;
        const file = pathInside(docsFolder, join(docsFolder, dirname(page.file), path));
        const isImage = file !== undefined && IMAGE_EXTENSIONS.has(extname(file).toLowerCase()) && isPublicDocsFile(docsFolder, file);
        return isImage ? file : undefined;
    }

    private pageTarget(file: string, link: string, anchor: string): LinkTarget {
        const target = this._pagesByFile.get(file);
        if (target === undefined) return problem(`${link} is not a page that is shown`);
        const isMissing = anchor === "" ? link.endsWith("#") : !this._headingIdsByFile.get(file)!.has(anchor);
        return isMissing ? problem(`${link} names no heading of ${file}`) : {kind: "page", address: target.address, anchor};
    }
}

function pageProblems(links: DocsLinks, page: DocsPage): readonly string[] {
    const blocks = withInnerBlocks(page.blocks);
    const images = blocks.filter(block => block.kind === "image");
    const linkAddresses = [
        ...blocks.flatMap(ownSpansOf).flatMap(span => span.link ?? []),
        ...images.flatMap(image => image.link ?? []),
    ];
    return [
        ...[...new Set(linkAddresses)].flatMap(link => {
            const target = links.targetOf(page, link);
            return target.kind === "problem" ? [target.problem] : [];
        }),
        ...images.filter(image => links.imageFileOf(page, image.path) === undefined).map(image => `the image ${image.path} is not a public picture file below the documentation folder`),
    ];
}

export function docsProblems(content: DocsContent): readonly string[] {
    const links = new DocsLinks(content);
    return everyPage(content).flatMap(page =>
        [...pageProblems(links, page), ...markerProblems(content.menu.docsFolder, page.blocks)].map(found => `${page.file}: ${found}`));
}
