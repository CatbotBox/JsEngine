import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {errorText} from "../debugging/errorText";
import {MemorySavedWorldStore} from "./memorySavedWorldStore";
import {SavedRecords} from "./savedRecords";
import {SavedWorld} from "./savedWorld";
import type {SavedWorldClock} from "./savedWorld";
import type {SavedWorldFormat} from "./savedWorldFormat";
import {requireLoadableWorld} from "./savedWorldStore";
import type {SavedWorldStore, StoredRecord, StoredWorld} from "./savedWorldStore";
import {UnmigratedRecords} from "./unmigratedRecords";

const NOT_OPENED = "SavedWorldNotOpened";

function notOpened(message: string): Error {
    const error = new Error(message);
    error.name = NOT_OPENED;
    return error;
}

export function isSavedWorldNotOpened(error: unknown): boolean {
    return error instanceof Error && error.name === NOT_OPENED;
}

export class SavedWorldPlace extends Resource {
    public constructor(public readonly store: SavedWorldStore = new MemorySavedWorldStore()) {
        super();
    }
}

class SavedWorldOpening extends Resource {
    public openedOrNone: Promise<SavedWorld> | undefined;
    public formatOrNone: SavedWorldFormat | undefined;
}

function every(intervalMs: number, tick: () => void): () => void {
    const timer: unknown = setInterval(tick, intervalMs);
    (timer as {unref?(): void}).unref?.();
    return () => clearInterval(timer as ReturnType<typeof setInterval>);
}

function migrated({version, records}: StoredWorld, format: SavedWorldFormat): UnmigratedRecords {
    const unmigrated = new UnmigratedRecords(records);
    for (let from = version; from < format.version; from++) {
        const migration = format.migrations[from];
        if (migration === undefined) throw new Error(`the game has no migration from version ${from} of its data to version ${from + 1}`);
        try {
            migration(unmigrated);
        } catch (error) {
            throw new Error(`the migration from version ${from} to version ${from + 1} failed: ${errorText(error)}`);
        }
    }
    return unmigrated;
}

async function loadedRecords(store: SavedWorldStore, format: SavedWorldFormat): Promise<SavedRecords> {
    const stored = await store.load({game: format.game, version: format.version});
    requireLoadableWorld({game: format.game, version: stored.version}, format);
    if (stored.version === format.version) return recordsOf(format, stored.records);
    const unmigrated = migrated(stored, format), records = recordsOf(format, unmigrated.records());
    await store.save({version: format.version, changes: unmigrated.changes()});
    console.log(`The world of "${format.game}" was brought from version ${stored.version} to version ${format.version}.`);
    return records;
}

function recordsOf(format: SavedWorldFormat, stored: readonly StoredRecord[]): SavedRecords {
    return new SavedRecords(format, stored);
}

async function opened(world: World, format: SavedWorldFormat, store: SavedWorldStore, clock: SavedWorldClock): Promise<SavedWorld> {
    let records: SavedRecords, hasStopped = false;
    world.onStopped.add(() => {
        hasStopped = true;
    });
    try {
        records = await loadedRecords(store, format);
    } catch (error) {
        await store.close().catch(() => undefined);
        throw notOpened(`The saved world in ${store.location} can't be used, and it was left as it is: ${errorText(error)}`);
    }
    const savedWorld = world.resources.insert(new SavedWorld(format, records, store, clock));
    if (hasStopped) savedWorld.abandon();
    else world.onStopped.add(() => savedWorld.abandon());
    return savedWorld;
}

export function openSavedWorld(world: World, format: SavedWorldFormat): void {
    const opening = world.resources.getOrCreate(SavedWorldOpening);
    if (opening.formatOrNone === format) return;
    if (opening.formatOrNone !== undefined) throw new Error("This world already has a saved world; list all collections in one format");
    opening.formatOrNone = format;
    const {store} = world.resources.getOrCreate(SavedWorldPlace);
    opening.openedOrNone = opened(world, format, store, {now: world.platform.now, every});
    opening.openedOrNone.catch(error => console.error(errorText(error)));
}

export async function savedWorldReady(world: World): Promise<SavedWorld | undefined> {
    return await world.resources.tryGet(SavedWorldOpening)?.openedOrNone;
}
