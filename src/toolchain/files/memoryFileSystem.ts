import {slashed} from "../repoPaths";
import type {FolderEntry, ToolchainFileSystem} from "./toolchainFileSystem";

const SEPARATOR = "/";
const ROOT_FOLDER = "/";
const UNKNOWN_TIME_MS = 0;
const MISSING_FILE_CODE = "ENOENT";
const NO_CONTENTS = "";

type EntryKind = "file" | "folder" | "link";

interface MemoryFile {
    readonly version: number;
    readonly writtenAtMs: number;
    readonly bytesOrText: Uint8Array | string;
    readonly sizeElsewhereOrNone?: number;
    textOrNone: string | undefined;
}

class MemoryEntry implements FolderEntry {
    public constructor(public readonly name: string, private readonly kind: EntryKind) {
    }

    public isFile(): boolean {
        return this.kind === "file";
    }

    public isDirectory(): boolean {
        return this.kind === "folder";
    }

    public isSymbolicLink(): boolean {
        return this.kind === "link";
    }
}

function parentOf(path: string): string {
    const end = path.lastIndexOf(SEPARATOR);
    return end <= 0 ? ROOT_FOLDER : path.slice(0, end);
}

function nameOf(path: string): string {
    return path.slice(path.lastIndexOf(SEPARATOR) + 1);
}

function childOf(folder: string, name: string): string {
    return folder === ROOT_FOLDER ? folder + name : folder + SEPARATOR + name;
}

function missing(path: string): Error {
    return Object.assign(new Error(`${MISSING_FILE_CODE}: no such file or folder, '${path}'`), {code: MISSING_FILE_CODE});
}

export class MemoryFileSystem implements ToolchainFileSystem {
    public readonly isCaseSensitive = true;
    private readonly files = new Map<string, MemoryFile>();
    private readonly folders = new Map<string, Map<string, EntryKind>>([[ROOT_FOLDER, new Map()]]);
    private readonly links = new Map<string, string>();
    private writes = 0;

    public exists(path: string): boolean {
        return this.isFile(path) || this.isFolder(path);
    }

    public isFile(path: string): boolean {
        return this.files.has(this.resolved(path));
    }

    public isFolder(path: string): boolean {
        return this.folders.has(this.resolved(path));
    }

    public readText(path: string): string {
        const file = this.heldFileAt(path);
        file.textOrNone ??= typeof file.bytesOrText === "string" ? file.bytesOrText : new TextDecoder("utf-8", {ignoreBOM: true}).decode(file.bytesOrText);
        return file.textOrNone;
    }

    public readBytes(path: string): Uint8Array<ArrayBuffer> {
        const {bytesOrText} = this.heldFileAt(path);
        return typeof bytesOrText === "string" ? new TextEncoder().encode(bytesOrText) : bytesOrText.slice();
    }

    public isHeld(path: string): boolean {
        return this.fileAt(path).sizeElsewhereOrNone === undefined;
    }

    public sizeOf(path: string): number {
        const {bytesOrText, sizeElsewhereOrNone} = this.fileAt(path);
        return sizeElsewhereOrNone ?? (typeof bytesOrText === "string" ? new TextEncoder().encode(bytesOrText).length : bytesOrText.length);
    }

    public writtenAtMs(path: string): number {
        return this.fileAt(path).writtenAtMs;
    }

    public writeText(path: string, text: string): void {
        this.write(path, text);
    }

    public write(path: string, bytesOrText: Uint8Array | string, writtenAtMs: number = UNKNOWN_TIME_MS): void {
        this.put(path, {version: ++this.writes, writtenAtMs, bytesOrText, textOrNone: undefined});
    }

    public noteFileElsewhere(path: string, size: number, writtenAtMs: number): void {
        this.put(path, {version: ++this.writes, writtenAtMs, bytesOrText: NO_CONTENTS, sizeElsewhereOrNone: size, textOrNone: undefined});
    }

    public remove(path: string): void {
        const target = this.resolved(path);
        if (this.files.delete(target)) {
            this.folders.get(parentOf(target))?.delete(nameOf(target));
            return;
        }
        const entries = this.folders.get(target);
        if (entries === undefined) throw missing(path);
        for (const name of [...entries.keys()]) this.removeEntry(childOf(target, name));
        this.folders.delete(target);
        this.folders.get(parentOf(target))?.delete(nameOf(target));
    }

    public link(path: string, target: string): void {
        this.links.set(slashed(path), slashed(target));
        this.list(slashed(path), "link");
    }

    public makeFolder(path: string): void {
        const folder = this.resolved(path);
        if (this.folders.has(folder)) return;
        if (this.files.has(folder)) throw new Error(`${path} is a file`);
        this.folders.set(folder, new Map());
        this.list(folder, "folder");
    }

    public entriesOf(folder: string): readonly FolderEntry[] {
        const entries = this.folders.get(this.resolved(folder));
        if (entries === undefined) throw missing(folder);
        return [...entries].map(([name, kind]) => new MemoryEntry(name, kind));
    }

    public realPathOf(path: string): string {
        const target = this.resolved(path);
        if (!this.files.has(target) && !this.folders.has(target)) throw missing(path);
        return target;
    }

    public stampOf(path: string): string | undefined {
        const target = this.resolved(path), file = this.files.get(target);
        return file === undefined ? this.folders.has(target) ? "" : undefined : String(file.version);
    }

    private removeEntry(path: string): void {
        if (!this.links.delete(path)) this.remove(path);
    }

    private put(path: string, file: MemoryFile): void {
        const target = this.resolved(path);
        if (this.folders.has(target)) throw new Error(`${path} is a folder`);
        this.files.set(target, file);
        this.list(target, "file");
    }

    private heldFileAt(path: string): MemoryFile {
        const file = this.fileAt(path);
        if (file.sizeElsewhereOrNone !== undefined) throw new Error(`${path} is too large to be held in memory`);
        return file;
    }

    private fileAt(path: string): MemoryFile {
        const file = this.files.get(this.resolved(path));
        if (file === undefined) throw missing(path);
        return file;
    }

    private list(path: string, kind: EntryKind): void {
        const parent = parentOf(path);
        this.makeFolder(parent);
        this.folders.get(parent)!.set(nameOf(path), kind);
    }

    private resolved(path: string): string {
        const asked = slashed(path), trimmed = asked.length > ROOT_FOLDER.length && asked.endsWith(SEPARATOR) ? asked.slice(0, -SEPARATOR.length) : asked;
        for (const [from, to] of this.links) {
            if (trimmed === from || trimmed.startsWith(from + SEPARATOR)) return to + trimmed.slice(from.length);
        }
        return trimmed;
    }
}
