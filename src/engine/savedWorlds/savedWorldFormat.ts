import type {SavedCollection} from "./savedCollection";
import type {SavedWorldIdentity} from "./savedWorldStore";
import type {UnmigratedRecords} from "./unmigratedRecords";

export type SavedWorldMigration = (records: UnmigratedRecords) => void;
export type SavedWorldMigrations = Readonly<Record<number, SavedWorldMigration>>;

export interface SavedWorldFormatOptions {
    readonly game: string;
    readonly collections: readonly SavedCollection<any>[];
    readonly version?: number;
    readonly migrations?: SavedWorldMigrations;
}

export interface SavedWorldFormat extends SavedWorldIdentity {
    readonly collections: ReadonlyMap<string, SavedCollection<unknown>>;
    readonly migrations: SavedWorldMigrations;
}

const FIRST_VERSION = 1;
const NO_MIGRATIONS: SavedWorldMigrations = {};
const GAME_NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}$/;

export function savedWorldFormat({game, collections, version = FIRST_VERSION, migrations = NO_MIGRATIONS}: SavedWorldFormatOptions): SavedWorldFormat {
    if (!GAME_NAME.test(game)) throw new Error(`"${game}" can't name the game of a saved world: use 1-64 letters, digits, spaces, "_" or "-"`);
    if (!Number.isInteger(version) || version < FIRST_VERSION) throw new Error(`The version of a saved world is a whole number from ${FIRST_VERSION} up, not ${version}`);
    const byName = new Map(collections.map(collection => [collection.name, collection]));
    if (byName.size !== collections.length) throw new Error(`The saved world of "${game}" has two collections of the same name`);
    return {game, version, collections: byName, migrations};
}
