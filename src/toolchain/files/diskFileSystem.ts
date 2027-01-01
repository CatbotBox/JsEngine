import {existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync} from "fs";
import {basename, dirname, join} from "path";
import type {FolderEntry, ToolchainFileSystem} from "./toolchainFileSystem";

const STAMP_SEPARATOR = "\u0000";

function withSwappedCase(text: string): string {
    return text.replace(/\w/g, letter => letter === letter.toUpperCase() ? letter.toLowerCase() : letter.toUpperCase());
}

function statsOrNone(path: string) {
    try {
        return statSync(path, {throwIfNoEntry: false});
    } catch {
        return undefined;
    }
}

class DiskFileSystem implements ToolchainFileSystem {
    private knownCaseSensitivity: boolean | undefined;

    public get isCaseSensitive(): boolean {
        return this.knownCaseSensitivity ??= !existsSync(join(dirname(__filename), withSwappedCase(basename(__filename))));
    }

    public exists(path: string): boolean {
        return existsSync(path);
    }

    public isFile(path: string): boolean {
        return statsOrNone(path)?.isFile() === true;
    }

    public isFolder(path: string): boolean {
        return statsOrNone(path)?.isDirectory() === true;
    }

    public readText(path: string): string {
        return readFileSync(path, "utf8");
    }

    public readBytes(path: string): Uint8Array<ArrayBuffer> {
        return new Uint8Array(readFileSync(path));
    }

    public writeText(path: string, text: string): void {
        mkdirSync(dirname(path), {recursive: true});
        writeFileSync(path, text);
    }

    public remove(path: string): void {
        rmSync(path);
    }

    public entriesOf(folder: string): readonly FolderEntry[] {
        return readdirSync(folder, {withFileTypes: true});
    }

    public realPathOf(path: string): string {
        return realpathSync.native(path);
    }

    public stampOf(path: string): string | undefined {
        const stats = statsOrNone(path);
        return stats === undefined ? undefined : `${stats.size}${STAMP_SEPARATOR}${stats.mtimeMs}`;
    }
}

export const DISK_FILE_SYSTEM: ToolchainFileSystem = new DiskFileSystem();
