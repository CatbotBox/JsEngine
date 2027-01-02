import type {LibraryProject} from "../../editor/project/projectLibraryApi";
import {isLibraryProject} from "../../editor/project/projectLibraryApi";
import {ProjectIdTakenError, StorageFullError} from "./projectStore";
import type {EntryChanges, ProjectStore, StoredEntry} from "./projectStore";

export const PROJECTS_DATABASE = "jsengine-projects";

const DATABASE_VERSION = 1;
const PROJECTS = "projects";
const ENTRIES = "entries";
const PROJECT_KEY = "id";
const ENTRY_KEY = ["projectId", "path"];
const ON_DISK_BEFORE_DONE: IDBTransactionOptions = {durability: "strict"};
const QUOTA_ERROR = "QuotaExceededError";
const TAKEN_ERROR = "ConstraintError";

interface EntryRecord extends StoredEntry {
    readonly projectId: string;
}

function resultOf<Result>(request: IDBRequest<Result>): Promise<Result> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function entriesOfProject(projectId: string): IDBKeyRange {
    return IDBKeyRange.bound([projectId], [projectId, []]);
}

function storageError(error: unknown, projectId: string): unknown {
    const name = (error as {readonly name?: string} | null)?.name;
    if (name === QUOTA_ERROR) return new StorageFullError("the browser's storage is full");
    return name === TAKEN_ERROR ? new ProjectIdTakenError(projectId) : error;
}

export class BrowserProjectStore implements ProjectStore {
    private constructor(private readonly database: IDBDatabase) {
        database.onversionchange = () => database.close();
    }

    public static async open(factory: IDBFactory): Promise<BrowserProjectStore> {
        const request = factory.open(PROJECTS_DATABASE, DATABASE_VERSION);
        request.onupgradeneeded = () => {
            request.result.createObjectStore(PROJECTS, {keyPath: PROJECT_KEY});
            request.result.createObjectStore(ENTRIES, {keyPath: ENTRY_KEY});
        };
        return new BrowserProjectStore(await resultOf(request));
    }

    public async projects(): Promise<readonly LibraryProject[]> {
        const records: readonly unknown[] = await resultOf(this.database.transaction(PROJECTS).objectStore(PROJECTS).getAll());
        return records.filter(isLibraryProject);
    }

    public async entriesOf(projectId: string): Promise<readonly StoredEntry[]> {
        return await resultOf(this.database.transaction(ENTRIES).objectStore(ENTRIES).getAll(entriesOfProject(projectId))) as EntryRecord[];
    }

    public add(project: LibraryProject, entries: readonly StoredEntry[]): Promise<void> {
        return this.written(project.id, (projects, stored) => {
            projects.add(project);
            stored.delete(entriesOfProject(project.id));
            for (const entry of entries) stored.put({projectId: project.id, ...entry});
        });
    }

    public change(project: LibraryProject, {written, removed}: EntryChanges): Promise<void> {
        return this.written(project.id, (projects, stored) => {
            projects.put(project);
            for (const path of removed) stored.delete([project.id, path]);
            for (const entry of written) stored.put({projectId: project.id, ...entry});
        });
    }

    public remove(projectId: string): Promise<void> {
        return this.written(projectId, (projects, stored) => {
            projects.delete(projectId);
            stored.delete(entriesOfProject(projectId));
        });
    }

    private written(projectId: string, write: (projects: IDBObjectStore, entries: IDBObjectStore) => void): Promise<void> {
        return new Promise((resolve, reject) => {
            const transaction = this.database.transaction([PROJECTS, ENTRIES], "readwrite", ON_DISK_BEFORE_DONE);
            const failed = (): void => reject(storageError(transaction.error, projectId));
            transaction.oncomplete = () => resolve();
            transaction.onabort = failed;
            write(transaction.objectStore(PROJECTS), transaction.objectStore(ENTRIES));
        });
    }
}
