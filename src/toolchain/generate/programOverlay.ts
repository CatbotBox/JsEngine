import {resolve} from "path";
import * as ts from "typescript";

export type ProgramOverlay = ReadonlyMap<string, string>;

const BACKSLASHES = /\\/g;
const KEY_SEPARATOR = "\n";

export function overlayKey(path: string): string {
    const key = resolve(path).replace(BACKSLASHES, "/");
    return ts.sys.useCaseSensitiveFileNames ? key : key.toLowerCase();
}

export function overlaidText(overlay: ProgramOverlay, path: string): string | undefined {
    return overlay.size === 0 ? undefined : overlay.get(overlayKey(path));
}

export function overlaySignature(overlay: ProgramOverlay): string {
    return [...overlay.keys()].sort().join(KEY_SEPARATOR);
}

export function overlaidCompilerHost(host: ts.CompilerHost, overlay: ProgramOverlay): ts.CompilerHost {
    return {
        ...host,
        fileExists: path => overlaidText(overlay, path) !== undefined || host.fileExists(path),
        readFile: path => overlaidText(overlay, path) ?? host.readFile(path),
        getSourceFile: (fileName, creation, onError, shouldCreateNewSourceFile) => {
            const text = overlaidText(overlay, fileName);
            return text === undefined ? host.getSourceFile(fileName, creation, onError, shouldCreateNewSourceFile) : ts.createSourceFile(fileName, text, creation);
        },
    };
}
