import {chmodSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {isOwnerKeyValue, newOwnerKeyValue, OwnerKey} from "../../editor/desktop";
import {CliError} from "../cliArguments";
import {PRIVATE_FILE_MODE, PRIVATE_FOLDER_MODE, userStateFolder} from "../userStateFolder";
import type {EnvironmentVariables} from "../userStateFolder";

const OWNER_KEY_FOLDER_NAME = "jsengine-owner";
export const OWNER_KEY_FILE = "key";
const UTF8 = "utf8";

export function ownerKeyFolder(environment: EnvironmentVariables = process.env): string {
    return userStateFolder(OWNER_KEY_FOLDER_NAME, {environment, temporaryFolder: tmpdir(), userIdOrNone: process.getuid?.()});
}

function makePrivateFolder(folder: string): void {
    mkdirSync(folder, {recursive: true, mode: PRIVATE_FOLDER_MODE});
    const info = lstatSync(folder), userIdOrNone = process.getuid?.();
    if (!info.isDirectory() || (userIdOrNone !== undefined && info.uid !== userIdOrNone)) throw new CliError(`${folder} is not a folder of your own; remove it and start again`);
    chmodSync(folder, PRIVATE_FOLDER_MODE);
}

function keptValueOrNone(path: string): string | undefined {
    try {
        const value = readFileSync(path, UTF8);
        return isOwnerKeyValue(value) ? value : undefined;
    } catch {
        return undefined;
    }
}

export function keptOwnerKey(folder: string = ownerKeyFolder()): OwnerKey {
    makePrivateFolder(folder);
    const path = join(folder, OWNER_KEY_FILE), kept = keptValueOrNone(path);
    if (kept !== undefined) return new OwnerKey(kept);
    const created = newOwnerKeyValue();
    rmSync(path, {force: true});
    writeFileSync(path, created, {mode: PRIVATE_FILE_MODE});
    return new OwnerKey(created);
}
