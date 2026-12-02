import {isAbsolute, relative, resolve, sep} from "path";
import {START_PROJECT_EXPORT} from "../projectLayout";
import {REPO_ROOT, slashed} from "../repoPaths";

export interface EditorBuildError {
    readonly message: string;
    readonly file?: string;
    readonly line?: number;
    readonly column?: number;
}

export interface EditorBuildPaths {
    readonly folder: string;
    readonly entry: string;
    readonly editorMain: string;
}

const DRIVE_PATH = /[A-Za-z]:[\\/]/;
const MISSING_EXPORT = /No matching export in "(.+?)" for import "(.+?)"/;
const PARENT_SEGMENT = "..";

function samePath(a: string, b: string): boolean {
    const left = resolve(a);
    const right = resolve(b);
    return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

function isInsideDirectory(root: string, path: string): boolean {
    const inside = relative(root, path);
    return inside === "" || (!isAbsolute(inside) && inside.split(sep)[0] !== PARENT_SEGMENT);
}

export function absoluteBuildPath(path: string): string {
    const drive = DRIVE_PATH.exec(path);
    return drive === null ? resolve(process.cwd(), path) : resolve(path.slice(drive.index));
}

export function buildError(log: {readonly message: string, readonly position?: {readonly file: string, readonly line: number, readonly column: number} | null}): EditorBuildError {
    const position = log.position;
    if (position === undefined || position === null) return {message: log.message};
    return {message: log.message, file: absoluteBuildPath(position.file), line: position.line, column: position.column};
}

export function projectDisplayPath(projectFolder: string, path: string): string {
    const inside = relative(projectFolder, path);
    const leavesFolder = inside.length === 0 || isAbsolute(inside) || inside.startsWith(PARENT_SEGMENT);
    return slashed(leavesFolder ? path : inside);
}

export function describeExtensionError(projectFolder: string, error: EditorBuildError): string {
    if (error.file === undefined) return error.message;
    return `${projectDisplayPath(projectFolder, error.file)}:${error.line ?? 0}:${error.column ?? 0}: ${error.message}`;
}

function displayPath(path: string, folder: string): string {
    if (isInsideDirectory(folder, path)) return slashed(relative(folder, path));
    if (isInsideDirectory(REPO_ROOT, path)) return slashed(relative(REPO_ROOT, path));
    return slashed(path);
}

export function describeBuildErrors(errors: readonly EditorBuildError[], paths: EditorBuildPaths): string[] {
    const entryPath = resolve(paths.folder, paths.entry);
    const described = errors.map(error => {
        const missing = MISSING_EXPORT.exec(error.message);
        if (missing !== null) {
            const exporter = absoluteBuildPath(missing[1]);
            const importer = error.file === undefined ? undefined : resolve(error.file);
            const fromEditorMain = importer !== undefined && samePath(importer, paths.editorMain);
            if (samePath(exporter, entryPath) || (fromEditorMain && missing[2] === START_PROJECT_EXPORT)) {
                return `entry ${slashed(paths.entry)} does not export ${missing[2]}`;
            }
        }
        if (error.file === undefined) return error.message;
        return `${displayPath(error.file, paths.folder)}:${error.line ?? 0}:${error.column ?? 0}: ${error.message}`;
    });
    return described.length > 0 ? described : ["bun build failed without reporting an error"];
}
