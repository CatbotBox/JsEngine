import type {SiteResponder} from "../../editor/desktop";
import {contentTypeOf, distFileFor} from "../../hosts/desktop";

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

export function builtSiteResponder(dist: string, headers: Readonly<Record<string, string>>): SiteResponder {
    return async request => {
        const url = new URL(request.url), path = distFileFor(dist, url.pathname);
        if (path !== undefined) return new Response(Bun.file(path), {headers: {...headers, "Content-Type": contentTypeOf(path)}});
        const folderPage = folderPageLocation(dist, url);
        if (folderPage !== undefined) return new Response(null, {status: HTTP_FOUND, headers: {...headers, Location: folderPage}});
        return new Response(NOT_FOUND_TEXT, {status: HTTP_NOT_FOUND, headers});
    };
}
