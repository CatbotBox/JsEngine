import type {World} from "../../engine/core/world";
import {DESKTOP_APP_PROTOCOL, SaveData, saveFolderNameOf} from "../../engine/saveData";
import type {SaveDataStore, SaveDataTexts} from "../../engine/saveData";
import {DesktopSaveDataStore} from "./desktopSaveDataStore";
import type {SaveDataFetch} from "./desktopSaveDataStore";
import {IndexedDbSaveDataStore, indexedDbSaveDataName} from "./indexedDbSaveDataStore";
import type {IndexedDbFactory} from "./indexedDbSaveDataStore";
import type {NamedLocks} from "./saveDataLocks";

export interface SaveDataGlobals {
    readonly location?: {readonly protocol: string};
    readonly indexedDB?: IndexedDbFactory;
    readonly fetch?: SaveDataFetch;
    readonly locks?: NamedLocks;
}

const NO_STORAGE_LOCATION = "this browser's storage";

function unavailable<T>(): Promise<T> {
    return Promise.reject(new Error("IndexedDB is not available here"));
}

class MissingSaveDataStore implements SaveDataStore {
    public readonly location = NO_STORAGE_LOCATION;

    public readAll(): Promise<SaveDataTexts> {
        return unavailable();
    }

    public write(): Promise<void> {
        return unavailable();
    }

    public remove(): Promise<void> {
        return unavailable();
    }

    public hold(): Promise<boolean> {
        return unavailable();
    }
}

export function workerSaveDataStore(globals: SaveDataGlobals, gameName: string): SaveDataStore {
    if (globals.location?.protocol === DESKTOP_APP_PROTOCOL && globals.fetch !== undefined) return new DesktopSaveDataStore(globals.fetch, saveFolderNameOf(gameName), globals.locks);
    if (globals.indexedDB !== undefined) return new IndexedDbSaveDataStore(globals.indexedDB, indexedDbSaveDataName(gameName), globals.locks);
    return new MissingSaveDataStore();
}

function workerGlobals(): SaveDataGlobals {
    const scope = globalThis as Partial<typeof globalThis>;
    const fetchFunction = scope.fetch;
    return {
        location: scope.location,
        indexedDB: scope.indexedDB,
        fetch: fetchFunction === undefined ? undefined : (url, init) => fetchFunction(url, init),
        locks: scope.navigator?.locks,
    };
}

export async function installSaveData(world: World, gameName: string): Promise<SaveData> {
    const saveData = world.resources.insert(await SaveData.open(workerSaveDataStore(workerGlobals(), gameName)));
    world.platform.holdQuitUntil?.(() => saveData.flush());
    return saveData;
}
