import {mkdtempSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";

export interface BrowserProfile {
    readonly folder: string;
    readonly isKept: boolean;
}

export function browserProfile(browserName: string, keptFolderOrNullForNew: string | null): BrowserProfile {
    return {folder: keptFolderOrNullForNew ?? mkdtempSync(join(tmpdir(), `jsengine-${browserName}-`)), isKept: keptFolderOrNullForNew !== null};
}
