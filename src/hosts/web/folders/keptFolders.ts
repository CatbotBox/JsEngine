import type {FolderHandle} from "./folderHandles";

export interface KeptFolders {
    keep(folder: FolderHandle): Promise<number>;

    folderOrNone(id: number): Promise<FolderHandle | undefined>;

    forget(id: number): Promise<void>;
}

export const FOLDERS_DATABASE = "jsengine-folders";

const DATABASE_VERSION = 1;
const FOLDERS = "folders";
const NUMBERED: IDBObjectStoreParameters = {autoIncrement: true};

function resultOf<Result>(request: IDBRequest<Result>): Promise<Result> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

export class BrowserKeptFolders implements KeptFolders {
    private opening: Promise<IDBDatabase> | undefined;

    public constructor(private readonly factory: IDBFactory) {
    }

    public async keep(folder: FolderHandle): Promise<number> {
        const reading = (await this.store("readonly")), [ids, folders] = await Promise.all([resultOf(reading.getAllKeys()), resultOf(reading.getAll())]);
        for (const [index, known] of (folders as FolderHandle[]).entries()) if (await folder.isSameEntry(known)) return ids[index] as number;
        return await resultOf((await this.store("readwrite")).add(folder)) as number;
    }

    public async folderOrNone(id: number): Promise<FolderHandle | undefined> {
        return await resultOf((await this.store("readonly")).get(id)) as FolderHandle | undefined;
    }

    public async forget(id: number): Promise<void> {
        await resultOf((await this.store("readwrite")).delete(id));
    }

    private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
        return (await (this.opening ??= this.opened())).transaction(FOLDERS, mode).objectStore(FOLDERS);
    }

    private async opened(): Promise<IDBDatabase> {
        const request = this.factory.open(FOLDERS_DATABASE, DATABASE_VERSION);
        request.onupgradeneeded = () => request.result.createObjectStore(FOLDERS, NUMBERED);
        try {
            const database = await resultOf(request);
            database.onversionchange = () => {
                database.close();
                this.opening = undefined;
            };
            return database;
        } catch (error) {
            this.opening = undefined;
            throw error;
        }
    }
}
