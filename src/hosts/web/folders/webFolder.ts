import {projectRelativePath} from "../../../engine/project/projectPaths";
import type {DiskFileContents, FileHandle, FileWriting, FolderHandle} from "./folderHandles";
import {FolderFileChangedError, FolderNameTakenError, FolderPathRefusedError, FolderTooLargeError, undefinedIfMissing} from "./folderProblems";

export interface FolderRules {
    readonly isLeftAlone: (path: string) => boolean;
    readonly separateFolderMarker: string;
    readonly maxEntries: number;
}

export interface FileStamp {
    readonly size: number;
    readonly modifiedMs: number;
}

export interface KnownFile extends FileStamp {
    readonly bytesOrNull: Uint8Array<ArrayBuffer> | null;
}

export interface ListedFile extends FileStamp {
    readonly contents: DiskFileContents;
}

export interface FolderListing {
    readonly files: Map<string, ListedFile>;
    readonly folders: Set<string>;
}

interface PlaceInFolder {
    readonly parent: FolderHandle;
    readonly name: string;
}

interface FoundFile {
    readonly path: string;
    readonly handle: FileHandle;
}

const SEPARATOR = "/";
const FILES_AT_ONCE = 64;
const READ_ATTEMPTS = 3;
const MAKE_MISSING = {create: true} as const;
const EMPTY_SIZE = 0;
const UNFINISHED_WRITE = /\.crswap$/i;

export const FOLDER_ROOT = "";

function pathIn(folder: string, name: string): string {
    return folder === FOLDER_ROOT ? name : folder + SEPARATOR + name;
}

function stampOf({size, lastModified}: DiskFileContents): FileStamp {
    return {size, modifiedMs: lastModified};
}

function sameStamp(a: FileStamp, b: FileStamp): boolean {
    return a.size === b.size && a.modifiedMs === b.modifiedMs;
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

export async function inGroups<Item>(items: readonly Item[], work: (item: Item) => Promise<void>): Promise<void> {
    for (let start = 0; start < items.length; start += FILES_AT_ONCE) await Promise.all(items.slice(start, start + FILES_AT_ONCE).map(work));
}

export class WebFolder {
    public constructor(private readonly root: FolderHandle, private readonly rules: FolderRules) {
    }

    public get name(): string {
        return this.root.name;
    }

    public async requireThere(): Promise<void> {
        for await (const _ of this.root.values()) return;
    }

    public async list(path: string = FOLDER_ROOT): Promise<FolderListing> {
        await this.requireThere();
        const listing: FolderListing = {files: new Map(), folders: new Set()}, found: FoundFile[] = [];
        if (path === FOLDER_ROOT) await this.listFolder(this.root, path, listing, found);
        else await this.listEntry(path, listing, found);
        await inGroups(found, async ({path: each, handle}) => {
            const contents = await handle.getFile().catch(undefinedIfMissing);
            if (contents !== undefined) listing.files.set(each, {...stampOf(contents), contents});
        });
        return listing;
    }

    public async isSpelled(path: string): Promise<boolean> {
        const place = await this.placeOf(path).catch(undefinedIfMissing);
        if (place === undefined) return false;
        for await (const {name} of place.parent.values()) if (name === place.name) return true;
        return false;
    }

    public async read(path: string): Promise<KnownFile & {readonly bytesOrNull: Uint8Array<ArrayBuffer>}> {
        const {parent, name} = await this.placeOf(path), handle = await parent.getFileHandle(name);
        for (let attempt = 1; ; attempt++) {
            const contents = await handle.getFile();
            try {
                return {...stampOf(contents), bytesOrNull: new Uint8Array(await contents.arrayBuffer())};
            } catch (error) {
                if (attempt === READ_ATTEMPTS) throw error;
            }
        }
    }

    public async write(path: string, bytes: Uint8Array<ArrayBuffer>, expectedOrNullIfNew: KnownFile | null): Promise<KnownFile> {
        const {parent, name} = await this.changeablePlaceOf(path), existing = await parent.getFileHandle(name).catch(undefinedIfMissing);
        if (existing === undefined) {
            if (expectedOrNullIfNew !== null) throw new FolderFileChangedError(path);
            return await this.writeNew(path, {parent, name}, bytes);
        }
        if (expectedOrNullIfNew === null) throw await this.isSpelled(path) ? new FolderFileChangedError(path) : new FolderNameTakenError(path);
        return await this.replace(path, existing, bytes, await this.unchangedStamp(path, existing, expectedOrNullIfNew));
    }

    public async remove(path: string, expected: KnownFile): Promise<void> {
        const {parent, name} = await this.changeablePlaceOf(path), existing = await parent.getFileHandle(name).catch(undefinedIfMissing);
        if (existing === undefined) return;
        await this.unchangedStamp(path, existing, expected);
        await parent.removeEntry(name);
    }

    public async makeFolder(path: string): Promise<void> {
        const {parent, name} = await this.changeablePlaceOf(path), existing = await parent.getDirectoryHandle(name).catch(undefinedIfMissing);
        if (existing === undefined) await parent.getDirectoryHandle(name, MAKE_MISSING);
        else if (!await this.isSpelled(path)) throw new FolderNameTakenError(path);
    }

    public async removeEmptyFolder(path: string): Promise<void> {
        const {parent, name} = await this.changeablePlaceOf(path);
        await parent.removeEntry(name).catch(undefinedIfMissing);
    }

    public async firstUnknownIn(path: string, isKnown: (path: string) => boolean): Promise<string | undefined> {
        const folder = await this.folderAt(path).catch(undefinedIfMissing);
        if (folder === undefined) return undefined;
        for await (const entry of folder.values()) {
            const inside = pathIn(path, entry.name);
            if (!isKnown(inside)) return inside;
            const unknown = entry.kind === "directory" ? await this.firstUnknownIn(inside, isKnown) : undefined;
            if (unknown !== undefined) return unknown;
        }
        return undefined;
    }

    private async writeNew(path: string, {parent, name}: PlaceInFolder, bytes: Uint8Array<ArrayBuffer>): Promise<KnownFile> {
        const handle = await parent.getFileHandle(name, MAKE_MISSING), made = stampOf(await handle.getFile());
        if (made.size !== EMPTY_SIZE) throw new FolderFileChangedError(path);
        try {
            return await this.replace(path, handle, bytes, made);
        } catch (error) {
            const left = await handle.getFile().catch(() => undefined);
            if (left !== undefined && sameStamp(stampOf(left), made)) await parent.removeEntry(name).catch(() => undefined);
            throw error;
        }
    }

    private async replace(path: string, handle: FileHandle, bytes: Uint8Array<ArrayBuffer>, before: FileStamp): Promise<KnownFile> {
        const writing = await handle.createWritable();
        try {
            await writing.write(bytes);
            await this.finish(path, handle, writing, before);
        } catch (error) {
            await writing.abort().catch(() => undefined);
            throw error;
        }
        const {lastModified} = await handle.getFile();
        return {size: bytes.length, modifiedMs: lastModified, bytesOrNull: bytes};
    }

    private async finish(path: string, handle: FileHandle, writing: FileWriting, before: FileStamp): Promise<void> {
        const now = await handle.getFile().catch(undefinedIfMissing);
        if (now === undefined || !sameStamp(stampOf(now), before)) throw new FolderFileChangedError(path);
        await writing.close();
    }

    private async unchangedStamp(path: string, handle: FileHandle, expected: KnownFile): Promise<FileStamp> {
        const contents = await handle.getFile(), stamp = stampOf(contents);
        const isSame = expected.bytesOrNull === null ? sameStamp(stamp, expected) : stamp.size === expected.size && sameBytes(new Uint8Array(await contents.arrayBuffer()), expected.bytesOrNull);
        if (!isSame) throw new FolderFileChangedError(path);
        return stamp;
    }

    private async listEntry(path: string, listing: FolderListing, found: FoundFile[]): Promise<void> {
        if (this.isSkipped(path)) return;
        const place = await this.placeOf(path).catch(undefinedIfMissing);
        if (place === undefined) return;
        for await (const entry of place.parent.values()) {
            if (entry.name !== place.name) continue;
            if (entry.kind === "directory") await this.listFolder(entry, path, listing, found);
            else found.push({path, handle: entry});
        }
    }

    private async listFolder(folder: FolderHandle, path: string, listing: FolderListing, found: FoundFile[]): Promise<void> {
        const entries: (FileHandle | FolderHandle)[] = [];
        try {
            for await (const entry of folder.values()) if (!this.isSkipped(pathIn(path, entry.name))) entries.push(entry);
        } catch (error) {
            if (path === FOLDER_ROOT) throw error;
            undefinedIfMissing(error);
            return;
        }
        if (path !== FOLDER_ROOT) listing.folders.add(path);
        const marker = path === FOLDER_ROOT ? undefined : entries.find(({kind, name}) => kind === "file" && name === this.rules.separateFolderMarker);
        const shown = marker === undefined ? entries : [marker];
        for (const entry of shown) if (entry.kind === "file") found.push({path: pathIn(path, entry.name), handle: entry});
        if (found.length + listing.folders.size > this.rules.maxEntries) throw new FolderTooLargeError(this.rules.maxEntries);
        await Promise.all(shown.map(async entry => entry.kind === "directory" ? await this.listFolder(entry, pathIn(path, entry.name), listing, found) : undefined));
    }

    private isSkipped(path: string): boolean {
        return UNFINISHED_WRITE.test(path) || this.rules.isLeftAlone(path);
    }

    private async changeablePlaceOf(path: string): Promise<PlaceInFolder> {
        if (this.isSkipped(path)) throw new FolderPathRefusedError(path);
        return await this.placeOf(path);
    }

    private async placeOf(path: string): Promise<PlaceInFolder> {
        const names = this.namesIn(path), name = names.pop()!;
        return {parent: await this.folderNamed(names), name};
    }

    private async folderAt(path: string): Promise<FolderHandle> {
        return await this.folderNamed(this.namesIn(path));
    }

    private async folderNamed(names: readonly string[]): Promise<FolderHandle> {
        let folder = this.root;
        for (const name of names) folder = await folder.getDirectoryHandle(name);
        return folder;
    }

    private namesIn(path: string): string[] {
        const inside = projectRelativePath(path);
        if (inside === undefined || inside !== path) throw new FolderPathRefusedError(path);
        return inside.split(SEPARATOR);
    }
}
