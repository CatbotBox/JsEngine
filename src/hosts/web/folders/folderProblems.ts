import {errorText} from "../../../engine/debugging/errorText";

const MISSING = "NotFoundError";

export class FolderFileChangedError extends Error {
    public constructor(public readonly path: string) {
        super(`${path} was changed by another program`);
        this.name = "FolderFileChangedError";
    }
}

export class FolderNameTakenError extends Error {
    public constructor(path: string) {
        super(`${path} cannot be made: the folder already has that name in other capital or small letters`);
        this.name = "FolderNameTakenError";
    }
}

export class FolderHoldsMoreError extends Error {
    public constructor(path: string, kept: string) {
        super(`${path} stays where it is, because it also holds ${kept}, which is left alone here. Move or remove it with another program.`);
        this.name = "FolderHoldsMoreError";
    }
}

export class FolderPathRefusedError extends Error {
    public constructor(path: string) {
        super(`${JSON.stringify(path)} is not a place in the folder that may be changed`);
        this.name = "FolderPathRefusedError";
    }
}

export class FolderTooLargeError extends Error {
    public constructor(maxEntries: number) {
        super(`The folder holds more than ${maxEntries} files and folders, which is too many to open in a browser`);
        this.name = "FolderTooLargeError";
    }
}

function nameOf(error: unknown): string | undefined {
    return (error as {readonly name?: string} | null)?.name;
}

export function isMissing(error: unknown): boolean {
    return nameOf(error) === MISSING;
}

export function undefinedIfMissing(error: unknown): undefined {
    if (!isMissing(error)) throw error;
    return undefined;
}

export function folderProblemText(error: unknown, folderName: string): string {
    switch (nameOf(error)) {
        case MISSING:
            return `The folder ${folderName}, or a part of it, is not there any more. It may have been moved, renamed or deleted, or its disk is not connected.`;
        case "NotAllowedError":
        case "SecurityError":
            return `The browser does not allow changes in the folder ${folderName}. Open the folder again and allow it.`;
        case "NoModificationAllowedError":
            return "The file is read-only, or another program is using it.";
        case "QuotaExceededError":
            return "There is no room left on the disk.";
        case "AbortError":
            return "The browser stopped the write, for example because its safety check did not allow this file.";
        case "InvalidModificationError":
            return `Something in the folder ${folderName} is left that the browser does not show, for example a link, so a folder stays.`;
        default:
            return errorText(error);
    }
}
