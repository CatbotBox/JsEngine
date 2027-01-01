export interface FolderEntry {
    readonly name: string;

    isFile(): boolean;

    isDirectory(): boolean;

    isSymbolicLink(): boolean;
}

export interface ToolchainFileSystem {
    readonly isCaseSensitive: boolean;

    exists(path: string): boolean;

    isFile(path: string): boolean;

    isFolder(path: string): boolean;

    readText(path: string): string;

    readBytes(path: string): Uint8Array<ArrayBuffer>;

    writeText(path: string, text: string): void;

    remove(path: string): void;

    entriesOf(folder: string): readonly FolderEntry[];

    realPathOf(path: string): string;

    stampOf(path: string): string | undefined;
}

export function textOrNone(fileSystem: ToolchainFileSystem, path: string): string | undefined {
    if (!fileSystem.isFile(path)) return undefined;
    try {
        return fileSystem.readText(path);
    } catch {
        return undefined;
    }
}
