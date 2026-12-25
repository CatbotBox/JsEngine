import {randomBytes} from "crypto";
import {constants} from "fs";
import {access, open, readdir, realpath, rename, rm, stat} from "fs/promises";
import {basename, dirname, join} from "path";

const UNFINISHED_SAVE_PREFIX = ".jsengine-";
const UNFINISHED_SAVE_SUFFIX = ".saving";
const UNFINISHED_SAVE_NAME_BYTES = 8;
const HEX_DIGITS_PER_BYTE = 2;
const UNFINISHED_SAVE_NAME = new RegExp(`^\\${UNFINISHED_SAVE_PREFIX}[0-9a-f]{${UNFINISHED_SAVE_NAME_BYTES * HEX_DIGITS_PER_BYTE}}\\${UNFINISHED_SAVE_SUFFIX}$`);
const FOLDERS_WITHOUT_SAVES: ReadonlySet<string> = new Set([".git", "node_modules"]);
export const ABANDONED_SAVE_AGE_MS = 24 * 60 * 60 * 1000;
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

export function undefinedIfMissing(error: unknown): undefined {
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
    return UNFINISHED_SAVE_NAME.test(basename(path));
}

export async function removeAbandonedSaves(folder: string, nowMs: number = Date.now()): Promise<void> {
    await Promise.all((await readdir(folder, {withFileTypes: true})).map(async entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) {
            if (!FOLDERS_WITHOUT_SAVES.has(entry.name)) await removeAbandonedSaves(path, nowMs);
            return;
        }
        if (!entry.isFile() || !isUnfinishedSave(entry.name)) return;
        const info = await stat(path).catch(undefinedIfMissing);
        if (info !== undefined && nowMs - info.mtimeMs > ABANDONED_SAVE_AGE_MS) await rm(path, {force: true});
    }));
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
