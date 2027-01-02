import type {LibraryProject} from "../../editor/project/projectLibraryApi";

export interface StoredEntry {
    readonly path: string;
    readonly bytesOrNullForFolder: Uint8Array<ArrayBuffer> | null;
    readonly writtenAtMs: number;
}

export interface EntryChanges {
    readonly written: readonly StoredEntry[];
    readonly removed: readonly string[];
}

export interface EntryOnDisk {
    readonly path: string;
    readonly sizeOnDisk: number;
    readonly writtenAtMs: number;
}

export type ShownEntry = StoredEntry | EntryOnDisk;

export interface ShownChanges {
    readonly written: readonly ShownEntry[];
    readonly removed: readonly string[];
}

export class ProjectIdTakenError extends Error {
}

export class StorageFullError extends Error {
}

export interface ProjectStore {
    projects(): Promise<readonly LibraryProject[]>;

    entriesOf(projectId: string): Promise<readonly StoredEntry[]>;

    add(project: LibraryProject, entries: readonly StoredEntry[]): Promise<void>;

    change(project: LibraryProject, changes: EntryChanges): Promise<void>;

    remove(projectId: string): Promise<void>;
}

export const NO_ENTRY_CHANGES: EntryChanges = {written: [], removed: []};

export class MemoryProjectStore implements ProjectStore {
    public failure: Error | undefined;
    private readonly records = new Map<string, LibraryProject>();
    private readonly entries = new Map<string, Map<string, StoredEntry>>();

    public async projects(): Promise<readonly LibraryProject[]> {
        return [...this.records.values()];
    }

    public async entriesOf(projectId: string): Promise<readonly StoredEntry[]> {
        return [...this.entries.get(projectId)?.values() ?? []];
    }

    public async add(project: LibraryProject, entries: readonly StoredEntry[]): Promise<void> {
        this.failIfBroken();
        if (this.records.has(project.id)) throw new ProjectIdTakenError(project.id);
        this.records.set(project.id, project);
        this.entries.set(project.id, new Map(entries.map(entry => [entry.path, entry])));
    }

    public async change(project: LibraryProject, {written, removed}: EntryChanges): Promise<void> {
        this.failIfBroken();
        const entries = this.entries.get(project.id);
        if (entries === undefined) throw new Error(`no stored project ${project.id}`);
        this.records.set(project.id, project);
        for (const path of removed) entries.delete(path);
        for (const entry of written) entries.set(entry.path, entry);
    }

    public async remove(projectId: string): Promise<void> {
        this.failIfBroken();
        this.records.delete(projectId);
        this.entries.delete(projectId);
    }

    private failIfBroken(): void {
        if (this.failure !== undefined) throw this.failure;
    }
}
