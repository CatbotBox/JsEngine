import {NO_HEADING} from "../navigation/readerHistory";
import type {ReaderPlace} from "../navigation/readerHistory";

export type LinkTarget =
    | {readonly kind: "page", readonly place: ReaderPlace}
    | {readonly kind: "outside", readonly url: string}
    | {readonly kind: "unknown"};

const WEB_ADDRESS = /^https?:\/\//;
const SCHEME = /^(?:[a-z][a-z0-9+.-]*:|\/)/i;
const PAGE_SUFFIX = ".md";
const HEADING_MARK = "#";
const PARENT_FOLDER = "..";
const DOCS_FOLDER = "docs";
const PLACE_PREFIX = "page:";
const UNKNOWN: LinkTarget = {kind: "unknown"};

export function pathFrom(address: string, relativePath: string): string {
    const parts = address.split("/").slice(0, -1);
    for (const part of relativePath.split("/")) {
        if (part === PARENT_FOLDER && parts.length > 0 && parts[parts.length - 1] !== PARENT_FOLDER) parts.pop();
        else if (part !== ".") parts.push(part);
    }
    return parts.join("/");
}

function repositoryPath(docsPath: string): string | undefined {
    if (!docsPath.startsWith(`${PARENT_FOLDER}/`)) return `${DOCS_FOLDER}/${docsPath}`;
    const path = docsPath.slice(PARENT_FOLDER.length + 1);
    return path.startsWith(PARENT_FOLDER) ? undefined : path;
}

export function linkTargetOf(address: string, link: string, repositoryUrl: string): LinkTarget {
    if (WEB_ADDRESS.test(link)) return {kind: "outside", url: link};
    if (SCHEME.test(link)) return UNKNOWN;
    const headingAt = link.indexOf(HEADING_MARK);
    const file = headingAt < 0 ? link : link.slice(0, headingAt), heading = headingAt < 0 ? NO_HEADING : link.slice(headingAt + HEADING_MARK.length);
    if (file === "") return {kind: "page", place: {address, heading}};
    const path = pathFrom(address, file);
    if (path.endsWith(PAGE_SUFFIX) && !path.startsWith(PARENT_FOLDER)) return {kind: "page", place: {address: path.slice(0, -PAGE_SUFFIX.length), heading}};
    const inRepository = repositoryPath(path);
    if (inRepository === undefined) return UNKNOWN;
    return {kind: "outside", url: encodeURI(`${repositoryUrl}/blob/HEAD/${inRepository}`) + (heading === NO_HEADING ? "" : HEADING_MARK + heading)};
}

export function writtenTarget(target: LinkTarget): string | undefined {
    switch (target.kind) {
        case "page": return `${PLACE_PREFIX}${target.place.address}${HEADING_MARK}${target.place.heading}`;
        case "outside": return target.url;
        case "unknown": return undefined;
    }
}

export function readTarget(written: string): LinkTarget {
    if (!written.startsWith(PLACE_PREFIX)) return {kind: "outside", url: written};
    const [address, heading = NO_HEADING] = written.slice(PLACE_PREFIX.length).split(HEADING_MARK);
    return {kind: "page", place: {address, heading}};
}
