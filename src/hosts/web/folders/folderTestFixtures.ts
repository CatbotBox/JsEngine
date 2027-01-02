import type {DiskFileContents, FileHandle, FileWriting, FolderAccess, FolderHandle, MakeMissing} from "./folderHandles";
import type {FolderChangeRecord, FolderObserver, FolderObserverClass, FolderWatchSources} from "./folderWatch";
import type {KeptFolders} from "./keptFolders";

interface FakeFile {
    readonly bytes: Uint8Array<ArrayBuffer>;
    readonly modifiedMs: number;
}

const SEPARATOR = "/";
const ROOT = "";
const FIRST_FOLDER_ID = 1;

function named(name: string, message: string): Error {
    return Object.assign(new Error(message), {name});
}

function notFound(path: string): Error {
    return named("NotFoundError", `${path} is not there`);
}

function within(folder: string, name: string): string {
    return folder === ROOT ? name : folder + SEPARATOR + name;
}

function parentOf(path: string): string {
    return path.includes(SEPARATOR) ? path.slice(0, path.lastIndexOf(SEPARATOR)) : ROOT;
}

export class FakeDisk {
    public access: FolderAccess = "granted";
    public answerToQuestion: FolderAccess = "granted";
    public isThere = true;
    public ignoresCase = false;
    public writeFailure: {readonly path: string, readonly stage: "create" | "write" | "close" | "remove", readonly error: Error} | undefined;
    public beforeClose: (() => void) | undefined;
    public afterReading: ((path: string) => void) | undefined;
    public readonly links = new Set<string>();
    public readonly touched: string[] = [];
    public readonly readPaths: string[] = [];
    private readonly files = new Map<string, FakeFile>();
    private readonly folders = new Set<string>();
    private nowMs = 1_000;

    public constructor(public readonly name: string, files: Readonly<Record<string, string>> = {}) {
        for (const [path, text] of Object.entries(files)) this.put(path, text);
    }

    public put(path: string, contents: string | Uint8Array): void {
        for (let folder = parentOf(path); folder !== ROOT; folder = parentOf(folder)) this.folders.add(folder);
        this.files.set(path, {bytes: typeof contents === "string" ? new TextEncoder().encode(contents) : new Uint8Array(contents), modifiedMs: ++this.nowMs});
    }

    public drop(path: string): void {
        for (const each of [...this.files.keys(), ...this.folders]) {
            if (each !== path && !each.startsWith(path + SEPARATOR)) continue;
            this.files.delete(each);
            this.folders.delete(each);
        }
    }

    public text(path: string): string | undefined {
        const file = this.files.get(path);
        return file === undefined ? undefined : new TextDecoder().decode(file.bytes);
    }

    public texts(): Record<string, string> {
        return Object.fromEntries([...this.files.keys()].sort().map(path => [path, this.text(path)!]));
    }

    public hasFolder(path: string): boolean {
        return this.folders.has(path);
    }

    public handle(path: string = ROOT): FolderHandle {
        const disk = this;
        return {
            kind: "directory",
            name: path === ROOT ? this.name : path.slice(path.lastIndexOf(SEPARATOR) + 1),
            async* values() {
                disk.requireFolder(path);
                for (const each of [...disk.folders]) if (parentOf(each) === path) yield disk.handle(each);
                for (const each of [...disk.files.keys()]) if (parentOf(each) === path) yield disk.fileHandle(each);
            },
            getFileHandle: async (name, options) => disk.fileHandle(disk.madeFile(within(path, name), options)),
            getDirectoryHandle: async (name, options) => disk.handle(disk.madeFolder(within(path, name), options)),
            removeEntry: async name => disk.removeEntry(within(path, name)),
            isSameEntry: async other => (other as {readonly disk?: FakeDisk}).disk === disk,
            queryPermission: async () => disk.access,
            requestPermission: async () => disk.access = disk.answerToQuestion,
            ...{disk},
        };
    }

    private fileHandle(path: string): FileHandle {
        return {
            kind: "file",
            name: path.slice(path.lastIndexOf(SEPARATOR) + 1),
            getFile: async () => this.contentsOf(path),
            createWritable: async () => this.writing(path),
        };
    }

    private contentsOf(path: string): DiskFileContents {
        this.requireThere(path);
        const file = this.files.get(path);
        if (file === undefined) throw notFound(path);
        return {
            size: file.bytes.length,
            lastModified: file.modifiedMs,
            arrayBuffer: async () => {
                this.readPaths.push(path);
                this.afterReading?.(path);
                if (this.files.get(path) !== file) throw named("NotReadableError", `${path} changed`);
                return file.bytes.slice().buffer;
            },
        };
    }

    private writing(path: string): FileWriting {
        this.requireThere(path);
        this.failAt(path, "create");
        let swap: Uint8Array<ArrayBuffer> = new Uint8Array(0), isOver = false;
        return {
            write: async bytes => {
                swap = bytes.slice(0, bytes.length / 2);
                this.failAt(path, "write");
                swap = bytes.slice();
            },
            close: async () => {
                if (isOver) throw new TypeError("the writing is over");
                this.failAt(path, "close");
                isOver = true;
                this.touched.push(path);
                this.put(path, swap);
            },
            abort: async () => {
                isOver = true;
            },
        };
    }

    private failAt(path: string, stage: string): void {
        if (stage === "write") this.beforeClose?.();
        if (this.writeFailure?.stage === stage && this.writeFailure.path === path) throw this.writeFailure.error;
    }

    private spelled(path: string, known: Iterable<string>): string | undefined {
        return [...known].find(each => each === path || (this.ignoresCase && each.toLowerCase() === path.toLowerCase()));
    }

    private madeFile(path: string, {create = false}: MakeMissing = {}): string {
        this.requireThere(path);
        if (this.links.has(path)) throw notFound(path);
        if (this.folders.has(path)) throw named("TypeMismatchError", `${path} is a folder`);
        if (this.spelled(path, this.files.keys()) === undefined) {
            if (!create) throw notFound(path);
            this.put(path, "");
        }
        return this.spelled(path, this.files.keys())!;
    }

    private madeFolder(path: string, {create = false}: MakeMissing = {}): string {
        this.requireThere(path);
        if (this.links.has(path)) throw notFound(path);
        if (this.files.has(path)) throw named("TypeMismatchError", `${path} is a file`);
        if (this.spelled(path, this.folders) === undefined) {
            if (!create) throw notFound(path);
            this.folders.add(path);
        }
        return this.spelled(path, this.folders)!;
    }

    private removeEntry(path: string): void {
        this.requireThere(path);
        this.failAt(path, "remove");
        if (!this.files.has(path) && !this.folders.has(path)) throw notFound(path);
        if ([...this.files.keys(), ...this.folders, ...this.links].some(each => parentOf(each) === path)) throw named("InvalidModificationError", `${path} is not empty`);
        this.touched.push(path);
        this.files.delete(path);
        this.folders.delete(path);
    }

    private requireFolder(path: string): void {
        this.requireThere(path);
        if (path !== ROOT && !this.folders.has(path)) throw notFound(path);
    }

    private requireThere(path: string): void {
        if (!this.isThere) throw notFound(path);
        if (this.access !== "granted") throw named("NotAllowedError", "not allowed");
    }
}

export class MemoryKeptFolders implements KeptFolders {
    private readonly folders = new Map<number, FolderHandle>();
    private nextId = FIRST_FOLDER_ID;

    public async keep(folder: FolderHandle): Promise<number> {
        for (const [id, known] of this.folders) if (await folder.isSameEntry(known)) return id;
        this.folders.set(this.nextId, folder);
        return this.nextId++;
    }

    public async folderOrNone(id: number): Promise<FolderHandle | undefined> {
        return this.folders.get(id);
    }

    public async forget(id: number): Promise<void> {
        this.folders.delete(id);
    }
}

export class FakeWatching {
    public readonly observers: {readonly tell: (records: readonly FolderChangeRecord[]) => void}[] = [];
    public readonly focusListeners = new Set<() => void>();
    public refusesToObserve = false;

    public sources(hasObserver: boolean): FolderWatchSources {
        return {observerOrNone: hasObserver ? this.observerClass() : undefined, focus: {onFocus: listener => {
            this.focusListeners.add(listener);
            return () => this.focusListeners.delete(listener);
        }}};
    }

    public tell(type: FolderChangeRecord["type"], path: string, movedFrom?: string): void {
        for (const {tell} of this.observers) tell([{type, relativePathComponents: path === ROOT ? [] : path.split(SEPARATOR), relativePathMovedFrom: movedFrom?.split(SEPARATOR) ?? null}]);
    }

    public focus(): void {
        for (const listener of this.focusListeners) listener();
    }

    private observerClass(): FolderObserverClass {
        const watching = this;
        return class implements FolderObserver {
            private readonly entry: {readonly tell: (records: readonly FolderChangeRecord[]) => void};

            public constructor(seen: (records: readonly FolderChangeRecord[]) => void) {
                this.entry = {tell: seen};
            }

            public async observe(): Promise<void> {
                if (watching.refusesToObserve) throw named("InvalidModificationError", "this disk cannot be observed");
                watching.observers.push(this.entry);
            }

            public disconnect(): void {
                const at = watching.observers.indexOf(this.entry);
                if (at >= 0) watching.observers.splice(at, 1);
            }
        };
    }
}
