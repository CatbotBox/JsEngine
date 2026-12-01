import {resolve} from "path";
import * as ts from "typescript";

export type ProgramOverlay = ReadonlyMap<string, string>;

const BACKSLASHES = /\\/g;
const DIRECTORY_SEPARATOR = "/";
const KEY_SEPARATOR = "\n";

export function overlayKey(path: string): string {
    const key = resolve(path).replace(BACKSLASHES, DIRECTORY_SEPARATOR);
    return ts.sys.useCaseSensitiveFileNames ? key : key.toLowerCase();
}

export function overlaidText(overlay: ProgramOverlay, path: string): string | undefined {
    return overlay.size === 0 ? undefined : overlay.get(overlayKey(path));
}

export function overlayHoldsDirectory(overlay: ProgramOverlay, path: string): boolean {
    if (overlay.size === 0) return false;
    const directory = overlayKey(path) + DIRECTORY_SEPARATOR;
    return [...overlay.keys()].some(key => key.startsWith(directory));
}

export function overlaySignature(overlay: ProgramOverlay): string {
    return [...overlay.keys()].sort().join(KEY_SEPARATOR);
}

export function overlaidCompilerHost(host: ts.CompilerHost, overlay: ProgramOverlay): ts.CompilerHost {
    return {
        ...host,
        fileExists: path => overlaidText(overlay, path) !== undefined || host.fileExists(path),
        directoryExists: path => overlayHoldsDirectory(overlay, path) || (host.directoryExists?.(path) ?? true),
        readFile: path => overlaidText(overlay, path) ?? host.readFile(path),
        getSourceFile: (fileName, creation, onError, shouldCreateNewSourceFile) => {
            const text = overlaidText(overlay, fileName);
            return text === undefined ? host.getSourceFile(fileName, creation, onError, shouldCreateNewSourceFile) : ts.createSourceFile(fileName, text, creation);
        },
    };
}
