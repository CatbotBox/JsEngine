import {lstatSync, readdirSync} from "fs";
import type {Stats} from "fs";
import {join} from "path";

export type WatchDepth = "tree" | "folder-only";
export type FolderPredicate = (path: string) => boolean;

const PATH_SEPARATOR = "/";
export const FOLDER_VERSION = "folder";

function entryVersion(info: Stats): string {
    return info.isDirectory() ? FOLDER_VERSION : `${info.mtimeMs}:${info.size}:${info.ino}`;
}

function versionOnDisk(path: string): string | undefined {
    const info = lstatSync(path, {throwIfNoEntry: false});
    return info === undefined ? undefined : entryVersion(info);
}

function readableVersion(path: string): string | undefined {
    try {
        return versionOnDisk(path);
    } catch {
        return undefined;
    }
}

function namesIn(folder: string): string[] {
    try {
        return readdirSync(folder);
    } catch {
        return [];
    }
}

function isBelow(folder: string, path: string): boolean {
    return folder === "" || path.startsWith(`${folder}${PATH_SEPARATOR}`);
}

export class FolderContents {
    private readonly versions = new Map<string, string>();
    private readonly foundByComparing = new Set<string>();

    public constructor(private readonly folder: string, private readonly depth: WatchDepth, private readonly skipsFolder: FolderPredicate) {
        this.read("", this.versions);
    }

    public skips(path: string): boolean {
        for (let end = path.indexOf(PATH_SEPARATOR); end !== -1; end = path.indexOf(PATH_SEPARATOR, end + 1)) {
            if (this.skipsFolder(path.slice(0, end))) return true;
        }
        return this.skipsFolder(path);
    }

    public changesReportedAt(path: string): string[] {
        const known = this.versions.get(path);
        const current = readableVersion(join(this.folder, path));
        if (this.foundByComparing.has(path) && current === known) return [];
        this.foundByComparing.delete(path);
        if (current === undefined) this.versions.delete(path);
        else this.versions.set(path, current);
        const isNewOrGoneFolder = current !== known && (current === FOLDER_VERSION || known === FOLDER_VERSION);
        return isNewOrGoneFolder ? [path, ...this.changesSinceKnown(path)] : [path];
    }

    public changesSinceKnown(below = ""): string[] {
        const current = new Map<string, string>();
        this.read(below, current);
        const gone = [...this.versions.keys()].filter(path => isBelow(below, path) && !current.has(path));
        const newOrChanged = [...current.keys()].filter(path => this.versions.get(path) !== current.get(path));
        for (const path of gone) this.versions.delete(path);
        for (const path of newOrChanged) this.versions.set(path, current.get(path)!);
        const changes = [...gone, ...newOrChanged];
        for (const path of changes) this.foundByComparing.add(path);
        return changes;
    }

    private read(below: string, versions: Map<string, string>): void {
        for (const name of namesIn(join(this.folder, below))) {
            const path = below === "" ? name : `${below}${PATH_SEPARATOR}${name}`;
            const version = readableVersion(join(this.folder, path));
            if (version === undefined || this.skipsFolder(path)) continue;
            versions.set(path, version);
            if (version === FOLDER_VERSION && this.depth === "tree") this.read(path, versions);
        }
    }
}
