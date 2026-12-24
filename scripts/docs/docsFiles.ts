import {existsSync, realpathSync, statSync} from "fs";
import {isAbsolute, join, relative, resolve, sep} from "path";

export const DOCS_FOLDER = resolve(__dirname, "..", "..", "docs");
export const PRIVATE_FOLDER = "plans";

const PATH_SEPARATOR = "/";
const PARENT_FOLDER = "..";

export function pathInside(folder: string, path: string): string | undefined {
    const inside = relative(folder, path);
    const [first] = inside.split(sep);
    return first === PARENT_FOLDER || isAbsolute(inside) ? undefined : inside.split(sep).join(PATH_SEPARATOR);
}

function isPublicPath(docsFolder: string, path: string): boolean {
    const inside = pathInside(docsFolder, path);
    return inside !== undefined && inside.split(PATH_SEPARATOR)[0] !== PRIVATE_FOLDER;
}

export function isPublicDocsPath(docsFolder: string, path: string): boolean {
    const full = join(docsFolder, path);
    return isPublicPath(docsFolder, full) && (!existsSync(full) || isPublicPath(realpathSync(docsFolder), realpathSync(full)));
}

export function isPublicDocsFile(docsFolder: string, path: string): boolean {
    const full = join(docsFolder, path);
    return isPublicDocsPath(docsFolder, path) && existsSync(full) && statSync(full).isFile();
}
