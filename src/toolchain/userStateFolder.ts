import {isAbsolute, join} from "path";

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

export interface StateFolderPlace {
    readonly environment: EnvironmentVariables;
    readonly temporaryFolder: string;
    readonly userIdOrNone: number | undefined;
}

export const PRIVATE_FOLDER_MODE = 0o700;
export const PRIVATE_FILE_MODE = 0o600;

export function userStateFolder(name: string, {environment, temporaryFolder, userIdOrNone}: StateFolderPlace): string {
    const runtimeFolder = environment.XDG_RUNTIME_DIR;
    const base = runtimeFolder !== undefined && isAbsolute(runtimeFolder) ? runtimeFolder : temporaryFolder;
    return join(base, userIdOrNone === undefined ? name : `${name}-${userIdOrNone}`);
}
