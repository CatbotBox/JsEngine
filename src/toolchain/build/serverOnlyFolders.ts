import {cpSync, existsSync} from "fs";
import {serverOnlyFolderOf} from "../../hosts/server";

export function copyServerOnlyFiles(fromScript: string, toScript: string): void {
    const folder = serverOnlyFolderOf(fromScript);
    if (existsSync(folder)) cpSync(folder, serverOnlyFolderOf(toScript), {recursive: true});
}
