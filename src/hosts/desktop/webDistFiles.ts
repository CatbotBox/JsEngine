import {existsSync, realpathSync, statSync} from "fs";
import {extname, isAbsolute, relative, resolve, sep} from "path";

export const ISOLATION_HEADERS: Readonly<Record<string, string>> = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
};

const CONTENT_TYPES: Readonly<Record<string, string>> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".obj": "text/plain; charset=utf-8",
    ".mtl": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml; charset=utf-8",
    ".ico": "image/x-icon",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".ppm": "image/x-portable-pixmap",
    ".meshcache": "application/octet-stream",
    ".wgsl": "text/wgsl; charset=utf-8",
};

export interface SiteFile {
    readonly path: string;
    readonly sitePath: string;
    readonly properAddressOrNone: string | undefined;
}

export function contentTypeOf(path: string): string {
    return CONTENT_TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
}

export const QUERY_OR_FRAGMENT = /[?#]/;

const SEPARATOR = "/";
const FOLDER_PAGE = "index.html";
const HIDDEN_PATH_CHARACTERS = /%(?:2f|5c|00)/i;
const DOT_SEGMENTS: ReadonlySet<string> = new Set([".", ".."]);
const NEEDLESSLY_ENCODED = /%(?:2d|2e|3\d|4[1-9a-f]|5[0-9af]|6[1-9a-f]|7[0-9ae])/i;
const SEVERAL_SEPARATORS = /\/{2,}/g;

function decodedPath(path: string): string | undefined {
    try {
        return decodeURIComponent(path);
    } catch {
        return undefined;
    }
}

export function hidesPathParts(urlPath: string): boolean {
    const [pathOnly] = urlPath.split(QUERY_OR_FRAGMENT, 1);
    return HIDDEN_PATH_CHARACTERS.test(pathOnly) || decodedPath(pathOnly)?.split(SEPARATOR).some(segment => DOT_SEGMENTS.has(segment)) === true;
}

export function distFileFor(distDirectory: string, urlPath: string): string | undefined {
    const [pathOnly] = urlPath.split(QUERY_OR_FRAGMENT, 1);
    const decoded = decodedPath(pathOnly);
    if (decoded === undefined || hidesPathParts(pathOnly)) return undefined;
    const path = resolve(distDirectory, "." + (decoded.endsWith(SEPARATOR) ? decoded + FOLDER_PAGE : decoded));
    const inside = relative(distDirectory, path);
    if (inside.startsWith("..") || isAbsolute(inside)) return undefined;
    return existsSync(path) && statSync(path).isFile() ? path : undefined;
}

export function sitePathOf(urlPath: string): string {
    const [pathOnly] = urlPath.split(QUERY_OR_FRAGMENT, 1);
    return (decodedPath(pathOnly) ?? pathOnly).replace(SEVERAL_SEPARATORS, SEPARATOR).slice(SEPARATOR.length);
}

export function siteFileFor(distDirectory: string, urlPath: string): SiteFile | undefined {
    const [pathOnly] = urlPath.split(QUERY_OR_FRAGMENT, 1), found = distFileFor(distDirectory, pathOnly);
    if (found === undefined) return undefined;
    const path = realpathSync.native(found), sitePath = relative(realpathSync.native(distDirectory), path).split(sep).join(SEPARATOR);
    if (sitePath.startsWith("..") || isAbsolute(sitePath)) return undefined;
    const properPath = SEPARATOR + (pathOnly.endsWith(SEPARATOR) ? sitePath.slice(0, sitePath.length - FOLDER_PAGE.length) : sitePath);
    const isProper = decodedPath(pathOnly) === properPath && !NEEDLESSLY_ENCODED.test(pathOnly);
    return {path, sitePath, properAddressOrNone: isProper ? undefined : properPath.split(SEPARATOR).map(encodeURIComponent).join(SEPARATOR)};
}
