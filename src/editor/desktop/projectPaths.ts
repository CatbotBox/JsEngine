import {isAbsolute, relative, sep} from "path";

const PARENT_FOLDER = "..";
const GIT_FOLDER_NAMES: readonly string[] = [".git", "git~1"];
const SEPARATORS = /[\\/]/;
const ENDING_WINDOWS_IGNORES = /[. ]*(:.*)?$/;

export function isInsideDirectory(root: string, path: string): boolean {
    const inside = relative(root, path);
    if (inside === "") return true;
    return !isAbsolute(inside) && inside.split(sep)[0] !== PARENT_FOLDER;
}

export function isInGitFolder(path: string): boolean {
    return path.split(SEPARATORS).some(name => GIT_FOLDER_NAMES.includes(name.toLowerCase().replace(ENDING_WINDOWS_IGNORES, "")));
}
