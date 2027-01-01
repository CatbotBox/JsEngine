import {join} from "path";
import * as ts from "typescript";
import {textOrNone} from "../files/toolchainFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {REPO_ROOT, slashed} from "../repoPaths";

export const TYPESCRIPT_LIBRARY_FOLDER = slashed(join(REPO_ROOT, "node_modules", "typescript", "lib"));

const LINE_BREAK = "\n";

function nothingToWrite(): void {
}

export function realPathOrSame(fileSystem: ToolchainFileSystem, path: string): string {
    try {
        return fileSystem.realPathOf(path);
    } catch {
        return path;
    }
}

export function foldersIn(fileSystem: ToolchainFileSystem, folder: string): string[] {
    if (!fileSystem.isFolder(folder)) return [];
    return fileSystem.entriesOf(folder)
        .filter(entry => entry.isDirectory() || (entry.isSymbolicLink() && fileSystem.isFolder(join(folder, entry.name))))
        .map(entry => entry.name)
        .sort();
}

export function compilerHostOf(fileSystem: ToolchainFileSystem): ts.CompilerHost {
    return {
        getSourceFile: (fileName, creation) => {
            const text = textOrNone(fileSystem, fileName);
            return text === undefined ? undefined : ts.createSourceFile(fileName, text, creation);
        },
        getDefaultLibLocation: () => TYPESCRIPT_LIBRARY_FOLDER,
        getDefaultLibFileName: options => `${TYPESCRIPT_LIBRARY_FOLDER}/${ts.getDefaultLibFileName(options)}`,
        writeFile: nothingToWrite,
        getCurrentDirectory: () => slashed(process.cwd()),
        useCaseSensitiveFileNames: () => fileSystem.isCaseSensitive,
        getCanonicalFileName: fileName => fileSystem.isCaseSensitive ? fileName : fileName.toLowerCase(),
        getNewLine: () => LINE_BREAK,
        fileExists: path => fileSystem.isFile(path),
        readFile: path => textOrNone(fileSystem, path),
        directoryExists: path => fileSystem.isFolder(path),
        getDirectories: path => foldersIn(fileSystem, path),
        realpath: path => slashed(realPathOrSame(fileSystem, path)),
    };
}
