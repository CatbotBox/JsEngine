import {createHash} from "crypto";
import {existsSync, linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {basename, dirname, isAbsolute, join, resolve} from "path";
import {folderKey} from "../../editor/desktop/projectLinks";

export type LiveWorldBackend = "cells" | "pixels";

export const LIVE_WORLD_BACKENDS: readonly LiveWorldBackend[] = ["cells", "pixels"];
export const DEFAULT_LIVE_WORLD_BACKEND: LiveWorldBackend = "cells";

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

export interface LiveWorldFiles {
    readonly statePath: string;
    readonly logPath: string;
}

interface LiveWorldIdentity {
    readonly startId: string;
    readonly pid: number;
    readonly projectFolder: string;
    readonly backend: LiveWorldBackend;
    readonly scenePathOrNull: string | null;
}

export interface StartingLiveWorld extends LiveWorldIdentity {
    readonly status: "starting";
}

export interface RunningLiveWorld extends LiveWorldIdentity {
    readonly status: "running";
    readonly port: number;
    readonly token: string;
    readonly startedAtMs: number;
}

export type LiveWorldRecord = StartingLiveWorld | RunningLiveWorld;

export type LiveWorldLookup =
    | {readonly kind: "none"}
    | {readonly kind: "stale"; readonly record: LiveWorldRecord}
    | {readonly kind: "live"; readonly record: LiveWorldRecord};

export type ProcessProbe = (pid: number) => boolean;

const STATE_FOLDER_NAME = "jsengine-worlds";
const KEY_HEX_LENGTH = 16;
const STATE_SUFFIX = ".json";
const LOG_SUFFIX = ".log";
const TEMPORARY_SUFFIX = ".tmp";
const PRIVATE_FOLDER_MODE = 0o700;
export const PRIVATE_FILE_MODE = 0o600;
const UNSAFE_NAME_CHARACTERS = /[^A-Za-z0-9_-]+/g;
const SAFE_NAME_REPLACEMENT = "_";
const ALREADY_EXISTS = "EEXIST";
const PROCESS_EXISTS_SIGNAL = 0;
const NO_SUCH_PROCESS = "ESRCH";
const UTF8 = "utf8";
const REPLACE_ATTEMPTS = 16;
const FIRST_REPLACE_RETRY_MS = 25;
const MAX_REPLACE_RETRY_MS = 250;
const RETRY_BACKOFF_FACTOR = 2;
const NONE: LiveWorldLookup = {kind: "none"};

function errorCodeOf(error: unknown): string | undefined {
    return typeof error === "object" && error !== null && "code" in error ? String(error.code) : undefined;
}

export function liveWorldStateFolder(environment: EnvironmentVariables, temporaryFolder: string, userIdOrNone: number | undefined): string {
    const runtimeFolder = environment.XDG_RUNTIME_DIR;
    const base = runtimeFolder !== undefined && isAbsolute(runtimeFolder) ? runtimeFolder : temporaryFolder;
    return join(base, userIdOrNone === undefined ? STATE_FOLDER_NAME : `${STATE_FOLDER_NAME}-${userIdOrNone}`);
}

export function defaultLiveWorldStateFolder(): string {
    return liveWorldStateFolder(process.env, tmpdir(), process.getuid?.());
}

export function liveWorldFiles(projectFolder: string, stateFolder: string): LiveWorldFiles {
    const absolute = resolve(projectFolder);
    const key = createHash("sha256").update(folderKey(absolute)).digest("hex").slice(0, KEY_HEX_LENGTH);
    const stem = `${basename(absolute).replace(UNSAFE_NAME_CHARACTERS, SAFE_NAME_REPLACEMENT)}-${key}`;
    return {statePath: join(stateFolder, stem + STATE_SUFFIX), logPath: join(stateFolder, stem + LOG_SUFFIX)};
}

function isIdentity(value: Record<string, unknown>): boolean {
    return typeof value.startId === "string" && Number.isSafeInteger(value.pid) && typeof value.projectFolder === "string"
        && (value.backend === "cells" || value.backend === "pixels") && (value.scenePathOrNull === null || typeof value.scenePathOrNull === "string");
}

export function liveWorldRecordOf(text: string): LiveWorldRecord | undefined {
    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch {
        return undefined;
    }
    if (typeof value !== "object" || value === null || !isIdentity(value as Record<string, unknown>)) return undefined;
    const record = value as Record<string, unknown>;
    if (record.status === "starting") return value as StartingLiveWorld;
    const running = record.status === "running" && Number.isSafeInteger(record.port) && typeof record.token === "string" && typeof record.startedAtMs === "number";
    return running ? value as RunningLiveWorld : undefined;
}

export function readLiveWorldRecord(statePath: string): LiveWorldRecord | undefined {
    try {
        return liveWorldRecordOf(readFileSync(statePath, UTF8));
    } catch {
        return undefined;
    }
}

function prepareStateFolder(statePath: string): void {
    mkdirSync(dirname(statePath), {recursive: true, mode: PRIVATE_FOLDER_MODE});
}

function writtenTemporaryRecord(statePath: string, record: LiveWorldRecord): string {
    prepareStateFolder(statePath);
    const temporary = `${statePath}.${process.pid}${TEMPORARY_SUFFIX}`;
    writeFileSync(temporary, JSON.stringify(record), {mode: PRIVATE_FILE_MODE});
    return temporary;
}

export function claimLiveWorldRecord(statePath: string, record: StartingLiveWorld): boolean {
    const temporary = writtenTemporaryRecord(statePath, record);
    try {
        linkSync(temporary, statePath);
        return true;
    } catch (error) {
        if (errorCodeOf(error) === ALREADY_EXISTS) return false;
        throw error;
    } finally {
        rmSync(temporary, {force: true});
    }
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

export async function replaceLiveWorldRecord(statePath: string, record: LiveWorldRecord): Promise<void> {
    const temporary = writtenTemporaryRecord(statePath, record);
    let retryMs = FIRST_REPLACE_RETRY_MS;
    for (let attempt = 1; ; attempt++) {
        try {
            renameSync(temporary, statePath);
            return;
        } catch (error) {
            if (attempt >= REPLACE_ATTEMPTS) {
                rmSync(temporary, {force: true});
                throw error;
            }
            await sleep(retryMs);
            retryMs = Math.min(MAX_REPLACE_RETRY_MS, retryMs * RETRY_BACKOFF_FACTOR);
        }
    }
}

export function removeLiveWorldRecord(statePath: string, startId: string): void {
    if (readLiveWorldRecord(statePath)?.startId === startId) rmSync(statePath, {force: true});
}

export function isProcessAlive(pid: number): boolean {
    try {
        process.kill(pid, PROCESS_EXISTS_SIGNAL);
        return true;
    } catch (error) {
        return errorCodeOf(error) !== NO_SUCH_PROCESS;
    }
}

export function lookUpLiveWorld(statePath: string, isAlive: ProcessProbe = isProcessAlive): LiveWorldLookup {
    if (!existsSync(statePath)) return NONE;
    const record = readLiveWorldRecord(statePath);
    if (record === undefined) {
        rmSync(statePath, {force: true});
        return NONE;
    }
    if (isAlive(record.pid)) return {kind: "live", record};
    rmSync(statePath, {force: true});
    return {kind: "stale", record};
}
