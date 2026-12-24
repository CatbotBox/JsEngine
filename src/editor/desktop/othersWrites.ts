import {createHash, randomBytes} from "crypto";
import {mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "fs";
import {homedir} from "os";
import {isAbsolute, join} from "path";

export interface OthersWrite {
    readonly absolutePath: string;
    readonly who: string;
}

export interface NotedWrite {
    readonly id: string;
    readonly writeOrUnreadable: OthersWrite | undefined;
}

export interface OthersWrites {
    note(write: OthersWrite): void;

    all(): readonly NotedWrite[];

    forget(ids: readonly string[]): void;
}

type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

const HASH = "sha256";
const HEX = "hex";
const UTF8 = "utf8";
const KEY_HEX_DIGITS = 32;
const STAMP_BYTES = 8;
const ID_SEPARATOR = "-";
const KEY_FIELD_SEPARATOR = "\0";
const NOTE_SUFFIX = ".json";
const UNFINISHED_NOTE_SUFFIX = ".writing";
const PRIVATE_FOLDER_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
const MISSING_FILE = "ENOENT";
const LOCAL_STATE_FOLDER = join(".local", "state");
const NOTES_FOLDER = join("jsengine", "others-writes");
const NO_NAMES: readonly string[] = [];

function keyOf({absolutePath, who}: OthersWrite): string {
    return createHash(HASH).update(absolutePath + KEY_FIELD_SEPARATOR + who).digest(HEX).slice(0, KEY_HEX_DIGITS);
}

function newIdOf(key: string): string {
    return key + ID_SEPARATOR + randomBytes(STAMP_BYTES).toString(HEX);
}

function isOfKey(id: string, key: string): boolean {
    return id.startsWith(key + ID_SEPARATOR);
}

function isMissing(error: unknown): boolean {
    return (error as {readonly code?: string}).code === MISSING_FILE;
}

function writeOrUnreadable(text: string): OthersWrite | undefined {
    try {
        const {absolutePath, who} = JSON.parse(text) as Partial<OthersWrite>;
        return typeof absolutePath === "string" && typeof who === "string" ? {absolutePath, who} : undefined;
    } catch {
        return undefined;
    }
}

export class RememberedOthersWrites implements OthersWrites {
    private readonly noted = new Map<string, OthersWrite>();

    public note(write: OthersWrite): void {
        const key = keyOf(write), older = [...this.noted.keys()].filter(id => isOfKey(id, key));
        this.noted.set(newIdOf(key), write);
        this.forget(older);
    }

    public all(): readonly NotedWrite[] {
        return [...this.noted].map(([id, write]) => ({id, writeOrUnreadable: write}));
    }

    public forget(ids: readonly string[]): void {
        for (const id of ids) this.noted.delete(id);
    }
}

export class KeptOthersWrites implements OthersWrites {
    public constructor(private readonly folder: string) {
    }

    public note(write: OthersWrite): void {
        mkdirSync(this.folder, {recursive: true, mode: PRIVATE_FOLDER_MODE});
        const key = keyOf(write), older = this.ids().filter(id => isOfKey(id, key));
        const path = this.pathOf(newIdOf(key)), unfinished = path + UNFINISHED_NOTE_SUFFIX;
        writeFileSync(unfinished, JSON.stringify(write), {mode: PRIVATE_FILE_MODE});
        renameSync(unfinished, path);
        this.forget(older);
    }

    public all(): readonly NotedWrite[] {
        return this.ids().flatMap(id => {
            const text = this.textOrNone(id);
            return text === undefined ? [] : [{id, writeOrUnreadable: writeOrUnreadable(text)}];
        });
    }

    public forget(ids: readonly string[]): void {
        for (const id of ids) rmSync(this.pathOf(id), {force: true});
    }

    private ids(): readonly string[] {
        return this.names().filter(name => name.endsWith(NOTE_SUFFIX)).map(name => name.slice(0, -NOTE_SUFFIX.length));
    }

    private names(): readonly string[] {
        try {
            return readdirSync(this.folder);
        } catch (error) {
            if (isMissing(error)) return NO_NAMES;
            throw error;
        }
    }

    private textOrNone(id: string): string | undefined {
        try {
            return readFileSync(this.pathOf(id), UTF8);
        } catch (error) {
            if (isMissing(error)) return undefined;
            throw error;
        }
    }

    private pathOf(id: string): string {
        return join(this.folder, id + NOTE_SUFFIX);
    }
}

export function othersWritesFolder(environment: EnvironmentVariables = process.env, homeFolder: string = homedir()): string {
    const stateFolder = environment.XDG_STATE_HOME;
    return join(stateFolder !== undefined && isAbsolute(stateFolder) ? stateFolder : join(homeFolder, LOCAL_STATE_FOLDER), NOTES_FOLDER);
}

export function keptOthersWrites(): OthersWrites {
    return new KeptOthersWrites(othersWritesFolder());
}
