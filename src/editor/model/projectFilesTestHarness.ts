import type {ProjectEntry} from "../project/projectFileSystem";
import type {ProjectFileOperations} from "./fileUndo";
import {EntityRefs, UndoStack} from "./undoStack";
import type {EditorRequester} from "./undoStack";

const NO_MTIME_MS = 0;
const NO_WORLD = {} as EditorRequester;

export class MemoryProjectFiles implements ProjectFileOperations {
    public readonly files = new Map<string, Uint8Array>();

    public async list(): Promise<readonly ProjectEntry[]> {
        return [...this.files].map(([path, contents]): ProjectEntry => ({path, kind: "file", size: contents.length, mtimeMs: NO_MTIME_MS}));
    }

    public async read(path: string): Promise<Uint8Array> {
        const contents = this.files.get(path);
        if (contents === undefined) throw new Error(`no file ${path}`);
        return contents;
    }

    public async write(path: string, contents: Uint8Array | string): Promise<void> {
        this.files.set(path, typeof contents === "string" ? new TextEncoder().encode(contents) : contents);
    }

    public async remove(path: string): Promise<void> {
        this.files.delete(path);
    }

    public async rename(from: string, to: string): Promise<void> {
        const contents = await this.read(from);
        this.files.delete(from);
        this.files.set(to, contents);
    }

    public async makeDirectory(): Promise<void> {
    }

    public text(path: string): string | undefined {
        const contents = this.files.get(path);
        return contents === undefined ? undefined : new TextDecoder().decode(contents);
    }

    public json(path: string): unknown {
        const text = this.text(path);
        return text === undefined ? undefined : JSON.parse(text);
    }
}

export function undoStackOver(files: ProjectFileOperations): UndoStack {
    return new UndoStack({client: NO_WORLD, refs: new EntityRefs(), files});
}
