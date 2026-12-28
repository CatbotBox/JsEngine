import type {SiteResponder} from "../../editor/desktop";
import {contentTypeOf, distFileFor} from "../../hosts/desktop";

export type SiteHeaders = Readonly<Record<string, string>>;
export type FileAnswer = (path: string, request: Request) => Promise<Response | undefined>;

export interface OtherAnswerHeaders {
    readonly notFound: SiteHeaders;
    readonly folderRedirect: SiteHeaders;
}

const NO_OTHER_HEADERS: OtherAnswerHeaders = {notFound: {}, folderRedirect: {}};
const HTTP_FOUND = 302;
const HTTP_NOT_FOUND = 404;
const NOT_FOUND_TEXT = "Not found";
const PATH_SEPARATOR = "/";
const BESIDE_THE_ADDRESS = "./";

function folderPageLocation(dist: string, url: URL): string | undefined {
    if (url.pathname.endsWith(PATH_SEPARATOR)) return undefined;
    const folder = url.pathname + PATH_SEPARATOR;
    if (distFileFor(dist, folder) === undefined) return undefined;
    return BESIDE_THE_ADDRESS + folder.slice(url.pathname.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length) + url.search;
}

function wholeFileAnswer(headers: SiteHeaders): FileAnswer {
    return async path => new Response(Bun.file(path), {headers: {...headers, "Content-Type": contentTypeOf(path)}});
}

export function builtSiteResponder(dist: string, headers: SiteHeaders, answerFile: FileAnswer = wholeFileAnswer(headers), otherAnswers: OtherAnswerHeaders = NO_OTHER_HEADERS): SiteResponder {
    return async request => {
        const url = new URL(request.url), path = distFileFor(dist, url.pathname);
        const fileAnswer = path === undefined ? undefined : await answerFile(path, request);
        if (fileAnswer !== undefined) return fileAnswer;
        const folderPage = folderPageLocation(dist, url);
        if (folderPage !== undefined) return new Response(null, {status: HTTP_FOUND, headers: {...headers, ...otherAnswers.folderRedirect, Location: folderPage}});
        return new Response(NOT_FOUND_TEXT, {status: HTTP_NOT_FOUND, headers: {...headers, ...otherAnswers.notFound}});
    };
}
