import {readdirSync} from "fs";
import {join} from "path";
import {hasProjectManifest} from "../project";
import {isWebProjectDataFile} from "./webDistFiles";

const PROJECT_FOLDERS_LEFT_OUT: ReadonlySet<string> = new Set([".jsengine", "node_modules"]);

export function projectDataFilesUnder(directory: string): string[] {
    return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) return PROJECT_FOLDERS_LEFT_OUT.has(entry.name) || hasProjectManifest(path) ? [] : projectDataFilesUnder(path);
        return isWebProjectDataFile(entry.name) ? [path] : [];
    });
}
