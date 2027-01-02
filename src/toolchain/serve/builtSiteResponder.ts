import type {SiteResponder} from "../../editor/desktop";
import {contentTypeOf, distFileFor, siteFileFor, sitePathOf} from "../../hosts/desktop";
import type {SiteFile} from "../../hosts/desktop";

export type SiteHeaders = Readonly<Record<string, string>>;
export type FileAnswer = (path: string, request: Request) => Promise<Response | undefined>;
export type SiteHeadersSetter = (headers: Headers, sitePath: string, request: Request) => void;

export interface OtherAnswerHeaders {
    readonly notFound: SiteHeaders;
    readonly folderRedirect: SiteHeaders;
}

export interface SiteAnswering {
    readonly answerFile?: FileAnswer;
    readonly otherAnswers?: OtherAnswerHeaders;
    readonly setHeaders?: SiteHeadersSetter;
    readonly onlyFolder?: string;
}

const NO_OTHER_HEADERS: OtherAnswerHeaders = {notFound: {}, folderRedirect: {}};
const HTTP_FOUND = 302;
const HTTP_NOT_FOUND = 404;
const NOT_FOUND_TEXT = "Not found";
const PATH_SEPARATOR = "/";
const BESIDE_THE_ADDRESS = "./";
const SITE_ROOT = "";

function folderPageLocation(dist: string, url: URL): string | undefined {
    if (url.pathname.endsWith(PATH_SEPARATOR)) return undefined;
    const folder = url.pathname + PATH_SEPARATOR;
    if (distFileFor(dist, folder) === undefined) return undefined;
    return BESIDE_THE_ADDRESS + folder.slice(url.pathname.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length) + url.search;
}

function wholeFileAnswer(headers: SiteHeaders): FileAnswer {
    return async path => new Response(Bun.file(path), {headers: {...headers, "Content-Type": contentTypeOf(path)}});
}

export function builtSiteResponder(dist: string, headers: SiteHeaders, {answerFile = wholeFileAnswer(headers), otherAnswers = NO_OTHER_HEADERS, setHeaders = () => undefined, onlyFolder = SITE_ROOT}: SiteAnswering = {}): SiteResponder {
    const redirected = (location: string): Response => new Response(null, {status: HTTP_FOUND, headers: {...headers, ...otherAnswers.folderRedirect, Location: location}});
    const answerTo = async (request: Request, url: URL, file: SiteFile | undefined, sitePath: string): Promise<Response> => {
        if (onlyFolder !== SITE_ROOT && sitePathOf(url.pathname) === SITE_ROOT) return redirected(BESIDE_THE_ADDRESS + onlyFolder + url.search);
        if (`${sitePath}${PATH_SEPARATOR}`.startsWith(onlyFolder)) {
            if (file?.properAddressOrNone !== undefined) return redirected(file.properAddressOrNone + url.search);
            const fileAnswer = file === undefined ? undefined : await answerFile(file.path, request);
            if (fileAnswer !== undefined) return fileAnswer;
            const folderPage = folderPageLocation(dist, url);
            if (folderPage !== undefined) return redirected(folderPage);
        }
        return new Response(NOT_FOUND_TEXT, {status: HTTP_NOT_FOUND, headers: {...headers, ...otherAnswers.notFound}});
    };
    return async request => {
        const url = new URL(request.url), file = siteFileFor(dist, url.pathname), sitePath = file?.sitePath ?? sitePathOf(url.pathname);
        const answer = await answerTo(request, url, file, sitePath);
        setHeaders(answer.headers, sitePath, request);
        return answer;
    };
}
