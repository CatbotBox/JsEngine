import {resolve} from "path";
import {usageError} from "../cliArguments";
import type {ParsedOptions} from "../cliArguments";
import {ONLINE_DATA_FOLDER} from "../repoPaths";

export const ONLINE_DATA_OPTION = "online-data";

export function onlineDataFolderOf(options: ParsedOptions): string {
    const folder = options.value(ONLINE_DATA_OPTION);
    if (folder?.trim() === "") throw usageError(`--${ONLINE_DATA_OPTION} needs a folder, e.g. --${ONLINE_DATA_OPTION} ../scores`);
    return folder === undefined ? ONLINE_DATA_FOLDER : resolve(folder);
}
