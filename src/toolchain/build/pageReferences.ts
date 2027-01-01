import {posix} from "path";
import {QUERY_OR_FRAGMENT} from "../../hosts/desktop/webDistFiles";

const SITE_PATH_SEPARATOR = "/";
const EXTERNAL_REFERENCE = /^[a-z]+:|^\/\//i;

export const PAGE_RESOURCE_REFERENCE = /<(?:script[^>]*\ssrc|link[^>]*\shref)="([^"]+)"/g;

export function sitePathOf(reference: string, pageFolder: string): string {
    const [path] = reference.split(QUERY_OR_FRAGMENT, 1);
    return path.startsWith(SITE_PATH_SEPARATOR) ? posix.normalize(path.slice(SITE_PATH_SEPARATOR.length)) : posix.join(pageFolder, path);
}

export function pageReferencesOf(html: string, pageFolder: string): string[] {
    return [...html.matchAll(PAGE_RESOURCE_REFERENCE)].map(match => match[1]).filter(path => !EXTERNAL_REFERENCE.test(path))
        .map(reference => sitePathOf(reference, pageFolder));
}
