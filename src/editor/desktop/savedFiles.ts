import {randomBytes} from "crypto";
import {constants} from "fs";
import {access, open, realpath, rename, rm, stat} from "fs/promises";
import {dirname, join} from "path";

const UNFINISHED_SAVE_PREFIX = ".jsengine-";
const UNFINISHED_SAVE_SUFFIX = ".saving";
const UNFINISHED_SAVE_NAME_BYTES = 8;
const ONLY_NEW_FILE = "wx";
const MISSING_FILE = "ENOENT";
const FILE_IN_USE: ReadonlySet<string | undefined> = new Set(["EPERM", "EACCES", "EBUSY"]);
const RENAME_ATTEMPTS = 16;
const FIRST_RENAME_RETRY_MS = 25;
const MAX_RENAME_RETRY_MS = 250;
const RETRY_BACKOFF_FACTOR = 2;

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

function errorCodeOf(error: unknown): string | undefined {
    return (error as {readonly code?: string}).code;
}

function undefinedIfMissing(error: unknown): undefined {
    if (errorCodeOf(error) !== MISSING_FILE) throw error;
    return undefined;
}

async function writableFileModeOf(path: string): Promise<number> {
    await access(path, constants.W_OK);
    return (await stat(path)).mode;
}

async function writeNewFile(path: string, contents: string | Uint8Array, modeOrUndefinedForDefault: number | undefined): Promise<void> {
    const file = await open(path, ONLY_NEW_FILE);
    try {
        if (modeOrUndefinedForDefault !== undefined) await file.chmod(modeOrUndefinedForDefault);
        await file.writeFile(contents);
        await file.sync();
    } finally {
        await file.close();
    }
}

export function isUnfinishedSave(path: string): boolean {
    return path.endsWith(UNFINISHED_SAVE_SUFFIX);
}

export async function renameOver(from: string, to: string): Promise<void> {
    let retryMs = FIRST_RENAME_RETRY_MS;
    for (let attempt = 1; ; attempt++) {
        try {
            await rename(from, to);
            return;
        } catch (error) {
            if (attempt >= RENAME_ATTEMPTS || !FILE_IN_USE.has(errorCodeOf(error))) throw error;
        }
        await sleep(retryMs);
        retryMs = Math.min(MAX_RENAME_RETRY_MS, retryMs * RETRY_BACKOFF_FACTOR);
    }
}

export async function saveFile(path: string, contents: string | Uint8Array): Promise<void> {
    const existing = await realpath(path).catch(undefinedIfMissing);
    const saved = existing ?? path;
    const mode = existing === undefined ? undefined : await writableFileModeOf(existing);
    const unfinished = join(dirname(saved), `${UNFINISHED_SAVE_PREFIX}${randomBytes(UNFINISHED_SAVE_NAME_BYTES).toString("hex")}${UNFINISHED_SAVE_SUFFIX}`);
    try {
        await writeNewFile(unfinished, contents, mode);
        await renameOver(unfinished, saved);
    } catch (error) {
        await rm(unfinished, {force: true});
        throw error;
    }
}
