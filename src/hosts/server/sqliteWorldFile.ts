import type * as Sqlite from "bun:sqlite";
import type * as Fs from "fs";
import type * as Path from "path";
import type {SavedBatch, SavedWorldIdentity, StoredRecord, StoredWorld} from "../../engine/savedWorlds";

export interface SqliteWorldFile {
    inspect(): SavedWorldIdentity | undefined;
    open(identity: SavedWorldIdentity): StoredWorld;
    save(batch: SavedBatch): string | undefined;
    close(): void;
}

export type LoadModule = (name: string) => unknown;

export function sqliteWorldFile(folder: string, loadModule: LoadModule): SqliteWorldFile {
    const {constants, Database} = loadModule("bun:sqlite") as typeof Sqlite;
    const {chmodSync, closeSync, existsSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, renameSync, rmSync, statSync} = loadModule("fs") as typeof Fs;
    const {join} = loadModule("path") as typeof Path;

    const WORLD_FILE = join(folder, "world.sqlite"), LOG_FILE = `${WORLD_FILE}-wal`, NEW_WORLD_FILE = `${WORLD_FILE}-new-${process.pid}`;
    const BACKUP_FOLDER = join(folder, "backups"), UNFINISHED_BACKUP_FILE = join(BACKUP_FOLDER, "unfinished-backup.tmp");
    const DAILY_BACKUP = /^world-\d{4}-\d{2}-\d{2}\.sqlite$/, MIGRATION_BACKUP = /^world-before-version-\d+-\d{4}-\d{2}-\d{2}T\d{6}\.sqlite$/;
    const KEPT_BACKUPS = 7;
    const BACKUP_RETRY_MS = 600_000;
    const PRIVATE_FOLDER_MODE = 0o700, PRIVATE_FILE_MODE = 0o600;
    const APPLICATION_ID = 0x4a735377;
    const STORE_FORMAT = 1;
    const SQLITE_MAGIC = "SQLite format 3\0";
    const HEADER_BYTES = 100, WRITE_MODE_OFFSET = 18, STORE_FORMAT_OFFSET = 60, APPLICATION_ID_OFFSET = 68, LOGGED_WRITE_MODE = 2;
    const BUSY_WAIT_MS = 2000;
    const LARGEST_IDLE_LOG_BYTES = 16 * 1024 * 1024;
    const DELETE_LOG_ON_CLOSE = 0;
    const INTACT = "ok";
    const DAMAGE_CODE = /^SQLITE_(CORRUPT|NOTADB|ERROR|IOERR_SHORT_READ|MISMATCH|TOOBIG|RANGE)/;
    const DATE_CHARACTERS = 10, TIME_CHARACTERS = 19;
    const MS_PER_MINUTE = 60_000;
    const TIME_SEPARATOR = ":";
    const CREATE_TABLES = `
        create table world (id integer primary key check (id = 1), game text not null, version integer not null, checksum integer not null) strict;
        create table records (collection text not null, key text not null, data text not null, checksum integer not null, primary key (collection, key)) strict, without rowid;
        pragma application_id = ${APPLICATION_ID};
        pragma user_version = ${STORE_FORMAT};
    `;
    const KEEP_IDENTITY = "insert or replace into world (id, game, version, checksum) values (1, $game, $version, $checksum)";
    const KEEP_RECORD = "insert or replace into records (collection, key, data, checksum) values ($collection, $key, $data, $checksum)";
    const REMOVE_RECORD = "delete from records where collection = $collection and key = $key";

    interface StoredIdentity extends SavedWorldIdentity {
        readonly checksum: number;
    }

    interface StoredRow {
        readonly collection: string;
        readonly key: string;
        readonly data: string;
        readonly checksum: number;
    }

    let databaseOrNone: Sqlite.Database | undefined, storedIdentity: SavedWorldIdentity | undefined;
    let heldFileId: number | undefined;
    let lastBackupDay: string | undefined, backupProblem: string | undefined, nextBackupTryMs = 0;

    function checksumOf(...parts: readonly (string | number)[]): number {
        return Bun.hash.crc32(JSON.stringify(parts));
    }

    function reasonOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }

    function codeOf(error: unknown): string {
        return String((error as {readonly code?: unknown}).code);
    }

    function isBusy(error: unknown): boolean {
        return codeOf(error).startsWith("SQLITE_BUSY");
    }

    function damaged(detail: string): Error {
        return new Error(`the file is damaged (${detail}); put it aside and restore a backup from ${BACKUP_FOLDER}`);
    }

    function syncToDisk(path: string): void {
        const descriptor = openSync(path, "r");
        try {
            fsyncSync(descriptor);
        } finally {
            closeSync(descriptor);
        }
    }

    function headerOf(path: string): Buffer {
        const header = Buffer.alloc(HEADER_BYTES), descriptor = openSync(path, "r");
        try {
            return header.subarray(0, readSync(descriptor, header, 0, HEADER_BYTES, 0));
        } finally {
            closeSync(descriptor);
        }
    }

    function hasLog(): boolean {
        return (statSync(LOG_FILE, {throwIfNoEntry: false})?.size ?? 0) > 0;
    }

    function isOwnFile(path: string): boolean {
        const header = headerOf(path);
        return header.length === HEADER_BYTES && header.readInt32BE(APPLICATION_ID_OFFSET) === APPLICATION_ID;
    }

    function requireOwnHeader(path: string): Buffer {
        const header = headerOf(path);
        if (header.length < HEADER_BYTES || header.toString("latin1", 0, SQLITE_MAGIC.length) !== SQLITE_MAGIC) throw damaged("it isn't an SQLite file, or its beginning is gone");
        if (header.readInt32BE(APPLICATION_ID_OFFSET) !== APPLICATION_ID) throw new Error("the file is a database of another program");
        const format = header.readInt32BE(STORE_FORMAT_OFFSET);
        if (format > STORE_FORMAT) throw new Error(`the file was written by a newer JsEngine (its format is ${format}, this one reads ${STORE_FORMAT}); update JsEngine`);
        return header;
    }

    function readIdentity(database: Sqlite.Database): SavedWorldIdentity {
        const stored = database.query<StoredIdentity, []>("select game, version, checksum from world").get();
        if (stored === null || stored.checksum !== checksumOf(stored.game, stored.version)) throw damaged("the name or the version of the game doesn't match its checksum");
        return {game: stored.game, version: stored.version};
    }

    function readRecords(database: Sqlite.Database): StoredRecord[] {
        return database.query<StoredRow, []>("select collection, key, data, checksum from records").all().map(({collection, key, data, checksum}) => {
            if (checksum !== checksumOf(collection, key, data)) throw damaged(`the record ${collection} "${key}" doesn't match its checksum`);
            return {collection, key, text: data};
        });
    }

    function explained<Result>(read: () => Result): Result {
        try {
            return read();
        } catch (error) {
            if (isBusy(error)) throw new Error("another server is using it; stop that one first, or give this one a folder of its own");
            if (DAMAGE_CODE.test(codeOf(error))) throw damaged(reasonOf(error));
            throw error;
        }
    }

    function requireIntact(database: Sqlite.Database): void {
        const findings = database.query<{readonly integrity_check: string}, []>("pragma integrity_check(1)").get()?.integrity_check;
        if (findings !== INTACT) throw damaged(String(findings));
    }

    function requireGoodBackup(path: string, identity: SavedWorldIdentity): void {
        requireOwnHeader(path);
        const database = new Database(path, {readonly: true, strict: true});
        try {
            requireIntact(database);
            readRecords(database);
            const copied = readIdentity(database);
            if (copied.game !== identity.game || copied.version !== identity.version) throw damaged("the copy differs from the world");
        } finally {
            database.close();
        }
    }

    function ownBackups(pattern: RegExp): string[] {
        if (!existsSync(BACKUP_FOLDER)) return [];
        return readdirSync(BACKUP_FOLDER).filter(name => pattern.test(name) && lstatSync(join(BACKUP_FOLDER, name)).isFile()).sort();
    }

    function inspect(): SavedWorldIdentity | undefined {
        return explained(() => {
            if (!existsSync(WORLD_FILE)) {
                if (hasLog()) throw new Error(`${LOG_FILE} is there but the file it belongs to is missing; put both back, or restore a backup from ${BACKUP_FOLDER}`);
                if (ownBackups(DAILY_BACKUP).length > 0) throw new Error(`the file is missing but ${BACKUP_FOLDER} has backups of it; restore one, or move that folder away to start a new world`);
                return undefined;
            }
            const header = requireOwnHeader(WORLD_FILE);
            if (header[WRITE_MODE_OFFSET] !== LOGGED_WRITE_MODE && hasLog()) throw new Error(`the file is a restored backup, but ${LOG_FILE} still belongs to the old world; move that one away`);
            databaseOrNone = heldDatabase();
            requireIntact(databaseOrNone);
            return readIdentity(databaseOrNone);
        });
    }

    function keepIdentity(database: Sqlite.Database, {game, version}: SavedWorldIdentity): void {
        database.query(KEEP_IDENTITY).run({game, version, checksum: checksumOf(game, version)});
    }

    function createWorldFile(identity: SavedWorldIdentity, firstBatchOrNone?: SavedBatch): void {
        mkdirSync(folder, {recursive: true, mode: PRIVATE_FOLDER_MODE});
        try {
            const database = new Database(NEW_WORLD_FILE, {readwrite: true, create: true, strict: true});
            try {
                chmodSync(NEW_WORLD_FILE, PRIVATE_FILE_MODE);
                database.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, DELETE_LOG_ON_CLOSE);
                database.run("pragma journal_mode = wal");
                database.run("pragma synchronous = full");
                database.run(CREATE_TABLES);
                keepIdentity(database, identity);
                if (firstBatchOrNone !== undefined) database.transaction(() => writeChanges(database, identity, firstBatchOrNone))();
            } finally {
                database.close();
            }
            syncToDisk(NEW_WORLD_FILE);
            linkSync(NEW_WORLD_FILE, WORLD_FILE);
            syncToDisk(folder);
        } finally {
            rmSync(NEW_WORLD_FILE, {force: true});
        }
    }

    function heldDatabase(): Sqlite.Database {
        const database = new Database(WORLD_FILE, {readwrite: true, create: false, strict: true});
        try {
            database.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, DELETE_LOG_ON_CLOSE);
            database.run(`pragma busy_timeout = ${BUSY_WAIT_MS}`);
            database.run("pragma locking_mode = exclusive");
            database.run("pragma synchronous = full");
            database.run("begin exclusive");
            database.run("commit");
            return database;
        } catch (error) {
            database.close();
            throw error;
        }
    }

    function requireWritable(database: Sqlite.Database, found: SavedWorldIdentity): void {
        try {
            database.run("begin immediate");
            keepIdentity(database, found);
            database.run("commit");
        } catch (error) {
            undoOpenStep(database);
            throw new Error(`it can't be written to (${reasonOf(error)}); make room on the disk, or make the disk and the folder writable`);
        }
    }

    function open(identity: SavedWorldIdentity): StoredWorld {
        return explained(() => {
            if (databaseOrNone === undefined) createWorldFile(identity);
            const database = databaseOrNone ??= heldDatabase(), found = readIdentity(database), records = readRecords(database);
            startLog(database);
            requireWritable(database, found);
            storedIdentity = found;
            return {version: found.version, records};
        });
    }

    function backUp(database: Sqlite.Database, identity: SavedWorldIdentity, name: string, pattern: RegExp): void {
        mkdirSync(BACKUP_FOLDER, {recursive: true, mode: PRIVATE_FOLDER_MODE});
        rmSync(UNFINISHED_BACKUP_FILE, {force: true});
        try {
            database.query("vacuum into $path").run({path: UNFINISHED_BACKUP_FILE});
            chmodSync(UNFINISHED_BACKUP_FILE, PRIVATE_FILE_MODE);
            syncToDisk(UNFINISHED_BACKUP_FILE);
            requireGoodBackup(UNFINISHED_BACKUP_FILE, identity);
            renameSync(UNFINISHED_BACKUP_FILE, join(BACKUP_FOLDER, name));
            syncToDisk(BACKUP_FOLDER);
        } finally {
            rmSync(UNFINISHED_BACKUP_FILE, {force: true});
        }
        for (const old of ownBackups(pattern).filter(each => each !== name).reverse().slice(KEPT_BACKUPS - 1)) {
            const path = join(BACKUP_FOLDER, old);
            if (isOwnFile(path)) rmSync(path);
        }
    }

    function localTimeText(): string {
        const now = new Date();
        return new Date(now.getTime() - now.getTimezoneOffset() * MS_PER_MINUTE).toISOString();
    }

    function backUpToday(database: Sqlite.Database, identity: SavedWorldIdentity): void {
        const today = localTimeText().slice(0, DATE_CHARACTERS), name = `world-${today}.sqlite`;
        if (today === lastBackupDay || Date.now() < nextBackupTryMs) return;
        try {
            if (!existsSync(join(BACKUP_FOLDER, name))) backUp(database, identity, name, DAILY_BACKUP);
            lastBackupDay = today;
            backupProblem = undefined;
        } catch (error) {
            nextBackupTryMs = Date.now() + BACKUP_RETRY_MS;
            backupProblem = `Today's backup of ${WORLD_FILE} failed: ${reasonOf(error)}. The world itself is being saved; the backup is tried again in ten minutes.`;
        }
    }

    function backUpBeforeVersion(database: Sqlite.Database, identity: SavedWorldIdentity, version: number): void {
        const time = localTimeText().slice(0, TIME_CHARACTERS).replaceAll(TIME_SEPARATOR, "");
        backUp(database, identity, `world-before-version-${version}-${time}.sqlite`, MIGRATION_BACKUP);
    }

    function writeChanges(database: Sqlite.Database, identity: SavedWorldIdentity, {version, changes}: SavedBatch): void {
        const keep = database.query(KEEP_RECORD), remove = database.query(REMOVE_RECORD);
        for (const {collection, key, textOrNoneWhenRemoved: data} of changes) {
            if (data === undefined) remove.run({collection, key});
            else keep.run({collection, key, data, checksum: checksumOf(collection, key, data)});
        }
        if (version !== identity.version) keepIdentity(database, {game: identity.game, version});
    }

    function undoOpenStep(database: Sqlite.Database): void {
        if (database.inTransaction) database.run("rollback");
    }

    function fileIdOf(path: string): number | undefined {
        return statSync(path, {throwIfNoEntry: false})?.ino;
    }

    function requireHeldFile(batch: SavedBatch, identity: SavedWorldIdentity): boolean {
        const fileId = fileIdOf(WORLD_FILE);
        if (databaseOrNone !== undefined && fileId === heldFileId) return true;
        if (fileId !== undefined && (databaseOrNone !== undefined || batch.isWholeWorld === true)) throw new Error("somebody put another file in its place; move that one away, and the world is written again");
        letGo();
        if (batch.isWholeWorld !== true) throw Object.assign(new Error(`${WORLD_FILE} was deleted or moved`), {isWorldGone: true});
        rmSync(LOG_FILE, {force: true});
        createWorldFile({game: identity.game, version: batch.version}, batch);
        lastBackupDay = undefined;
        nextBackupTryMs = 0;
        databaseOrNone = heldDatabase();
        startLog(databaseOrNone);
        return false;
    }

    function letGo(): void {
        const database = databaseOrNone;
        databaseOrNone = undefined;
        try {
            database?.close();
        } catch {
            return;
        }
    }

    function startLog(database: Sqlite.Database): void {
        database.run("pragma journal_mode = wal");
        database.run(`pragma journal_size_limit = ${LARGEST_IDLE_LOG_BYTES}`);
        heldFileId = fileIdOf(WORLD_FILE);
    }

    function save(batch: SavedBatch): string | undefined {
        const identity = storedIdentity;
        if (identity === undefined) throw new Error("the world isn't open");
        if (!requireHeldFile(batch, identity)) {
            storedIdentity = {game: identity.game, version: batch.version};
            backUpToday(databaseOrNone!, storedIdentity);
            return backupProblem;
        }
        if (batch.changes.length === 0 && batch.version === identity.version) return backupProblem;
        const database = databaseOrNone!;
        if (batch.version !== identity.version) backUpBeforeVersion(database, identity, batch.version);
        undoOpenStep(database);
        database.run("begin immediate");
        try {
            writeChanges(database, identity, batch);
            database.run("commit");
        } catch (error) {
            undoOpenStep(database);
            throw error;
        }
        storedIdentity = {game: identity.game, version: batch.version};
        backUpToday(database, storedIdentity);
        return backupProblem;
    }

    function close(): void {
        databaseOrNone?.close();
        databaseOrNone = storedIdentity = undefined;
    }

    return {inspect, open, save, close};
}
