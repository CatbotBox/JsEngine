import {isInGitFolder} from "../../editor/desktop/projectPaths";
import {isBuildInput} from "../../editor/desktop/projectBuildInputs";
import {EDITOR_SETTINGS_FILE} from "../../editor/project/editorSettings";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {errorText} from "../../engine/debugging/errorText";
import {FOLDER_ROOT, FolderHoldsMoreError, FolderPathRefusedError, inGroups, sameBytes, WebFolder} from "../../hosts/web/folders";
import type {FolderHandle, FolderListing, FolderRules, KnownFile, ListedFile} from "../../hosts/web/folders";
import type {EntryChanges, ShownChanges, ShownEntry, StoredEntry} from "./projectStore";

type UndoStep = () => Promise<void>;

interface FoundOnDisk {
    readonly path: string;
    readonly files: ReadonlyMap<string, KnownFile>;
    readonly folders: ReadonlySet<string>;
}

const SEPARATOR = "/";
const PACKAGES_FOLDER = "node_modules";
const EDITOR_FOLDER = EDITOR_SETTINGS_FILE.slice(0, EDITOR_SETTINGS_FILE.indexOf(SEPARATOR));
const UNFINISHED_SAVE = /(^|\/)\.jsengine-[0-9a-f]+\.saving$/;
const TEXT_FILE = /\.(json|jsonc|txt|md|wgsl|glsl|css|html|csv|xml|ya?ml)$/i;
const KILOBYTE = 1024;
const HELD_IN_MEMORY_UP_TO_BYTES = 256 * KILOBYTE;
const FOLDER_TIME_MS = 0;
const PATHS_LOOKED_AT_ONE_BY_ONE = 50;

const NOTHING_LISTED: FolderListing = {files: new Map(), folders: new Set()};

export const MAX_FOLDER_ENTRIES = 20_000;

function isLeftAlone(path: string): boolean {
    const names = path.toLowerCase().split(SEPARATOR);
    return isInGitFolder(path) || names.includes(PACKAGES_FOLDER) || UNFINISHED_SAVE.test(path) || (names.includes(EDITOR_FOLDER) && path !== EDITOR_FOLDER && path !== EDITOR_SETTINGS_FILE);
}

export const PROJECT_FOLDER_RULES: FolderRules = {isLeftAlone, separateFolderMarker: PROJECT_MANIFEST_FILE, maxEntries: MAX_FOLDER_ENTRIES};

function isHeldInMemory(path: string, size: number): boolean {
    return size <= HELD_IN_MEMORY_UP_TO_BYTES || isBuildInput(path) || TEXT_FILE.test(path);
}

function isAtOrUnder(folder: string, path: string): boolean {
    return folder === FOLDER_ROOT || path === folder || path.startsWith(folder + SEPARATOR);
}

function withParents(path: string): string[] {
    const names = path.split(SEPARATOR);
    return names.map((_, index) => names.slice(0, index + 1).join(SEPARATOR));
}

function deepestFirst(a: string, b: string): number {
    return b.split(SEPARATOR).length - a.split(SEPARATOR).length;
}

function folderEntry(path: string): StoredEntry {
    return {path, bytesOrNullForFolder: null, writtenAtMs: FOLDER_TIME_MS};
}

function fileEntry(path: string, {size, modifiedMs, bytesOrNull}: KnownFile): ShownEntry {
    return bytesOrNull === null ? {path, sizeOnDisk: size, writtenAtMs: modifiedMs} : {path, bytesOrNullForFolder: bytesOrNull, writtenAtMs: modifiedMs};
}

function isSameFile(a: KnownFile, b: KnownFile): boolean {
    return a.bytesOrNull === null && b.bytesOrNull === null ? a.size === b.size && a.modifiedMs === b.modifiedMs : a.bytesOrNull === b.bytesOrNull;
}

export class FolderPartlyChangedError extends Error {
    public constructor(problem: string, paths: readonly string[]) {
        super(`${problem} These had been changed already and could not be put back: ${paths.join(", ")}.`);
        this.name = "FolderPartlyChangedError";
    }
}

export class FolderProject {
    private readonly folder: WebFolder;
    private readonly files = new Map<string, KnownFile>();
    private readonly folders = new Set<string>();

    public constructor(handle: FolderHandle) {
        this.folder = new WebFolder(handle, PROJECT_FOLDER_RULES);
    }

    public get name(): string {
        return this.folder.name;
    }

    public async look(pathsOrUndefinedForAll?: readonly string[]): Promise<ShownChanges> {
        const paths = pathsOrUndefinedForAll?.filter(path => !isLeftAlone(path));
        if (paths === undefined || paths.length > PATHS_LOOKED_AT_ONE_BY_ONE || paths.some(path => path.endsWith(SEPARATOR + PROJECT_MANIFEST_FILE))) return this.noteAll([await this.foundUnder(FOLDER_ROOT)]);
        const found: FoundOnDisk[] = [];
        for (const path of paths) if (!this.isInSeparateFolder(path)) found.push(await this.foundUnder(path));
        return this.noteAll(found);
    }

    public entries(): ShownEntry[] {
        return [...[...this.folders].sort().map(folderEntry), ...[...this.files].map(([path, file]) => fileEntry(path, file))];
    }

    public async bytesOf(path: string): Promise<Uint8Array<ArrayBuffer>> {
        return (await this.folder.read(path)).bytesOrNull;
    }

    public async keep({written, removed}: EntryChanges): Promise<void> {
        for (const path of [...removed, ...written.map(entry => entry.path)]) if (isLeftAlone(path)) throw new FolderPathRefusedError(path);
        for (const path of removed) await this.requireOnlyKnownIn(path);
        const undo: [string, UndoStep][] = [], mayBeUndone = written.length + removed.length > 1;
        try {
            for (const entry of written) undo.push([entry.path, await this.keepEntry(entry, mayBeUndone)]);
            for (const path of [...removed].sort(deepestFirst)) undo.push([path, await this.removeEntry(path, mayBeUndone)]);
        } catch (error) {
            await this.takeBack(undo, error);
            throw error;
        }
    }

    public async keepGenerated(folder: string, shown: readonly ShownEntry[]): Promise<void> {
        const own = shown.flatMap(entry => "sizeOnDisk" in entry || entry.bytesOrNullForFolder === null ? [] : [{...entry, bytes: entry.bytesOrNullForFolder}]), shownPaths = new Set(shown.map(({path}) => path));
        const differing = () => own.filter(({path, bytes}) => {
            const known = this.files.get(path)?.bytesOrNull;
            return known === undefined || known === null || !sameBytes(known, bytes);
        });
        const gone = () => [...this.files.keys()].filter(path => isAtOrUnder(folder, path) && !shownPaths.has(path));
        const outdated = [...differing().map(({path}) => path), ...gone()];
        if (outdated.length === 0) return;
        for (const path of outdated) this.noteAll([await this.foundUnder(path)]);
        for (const {path, bytes, writtenAtMs} of differing()) {
            for (const parent of withParents(path).slice(0, -1)) if (!this.folders.has(parent)) await this.keepEntry(folderEntry(parent), false);
            await this.keepEntry({path, bytesOrNullForFolder: bytes, writtenAtMs}, false);
        }
        for (const path of outdated) if (!shownPaths.has(path)) await this.removeKnown(path);
    }

    private async foundUnder(path: string): Promise<FoundOnDisk> {
        const isThere = path === FOLDER_ROOT || await this.isReallyCalled(path);
        if (!isThere) await this.folder.requireThere();
        const listed = isThere ? await this.folder.list(path) : NOTHING_LISTED, files = new Map<string, KnownFile>();
        await inGroups([...listed.files], async ([each, file]) => void files.set(each, await this.readFile(each, file)));
        return {path, files, folders: listed.folders};
    }

    private noteAll(found: readonly FoundOnDisk[]): ShownChanges {
        const written = new Map<string, ShownEntry>(), removed = new Set<string>();
        for (const {path, files, folders} of found) {
            for (const known of [...this.files.keys(), ...this.folders]) {
                if (!isAtOrUnder(path, known) || (this.files.has(known) ? files : folders).has(known)) continue;
                this.files.delete(known);
                this.folders.delete(known);
                written.delete(known);
                removed.add(known);
            }
            const parents = path === FOLDER_ROOT || (files.size === 0 && folders.size === 0) ? [] : withParents(path).slice(0, -1);
            for (const folder of [...parents, ...folders].sort()) {
                if (this.folders.has(folder)) continue;
                this.folders.add(folder);
                written.set(folder, folderEntry(folder));
            }
            for (const [each, file] of files) {
                const before = this.files.get(each);
                this.files.set(each, file);
                if (before === undefined || !isSameFile(before, file)) written.set(each, fileEntry(each, file));
            }
        }
        return {written: [...written.values()], removed: [...removed].sort(deepestFirst)};
    }

    private async readFile(path: string, {size, modifiedMs, contents}: ListedFile): Promise<KnownFile> {
        const before = this.files.get(path), unread: KnownFile = {size, modifiedMs, bytesOrNull: null};
        if (before !== undefined && before.size === size && before.modifiedMs === modifiedMs) return before;
        if (!isHeldInMemory(path, size)) return unread;
        try {
            const now = await contents.arrayBuffer().then((buffer): KnownFile => ({...unread, bytesOrNull: new Uint8Array(buffer)}), () => this.folder.read(path));
            return before !== undefined && before.bytesOrNull !== null && sameBytes(before.bytesOrNull, now.bytesOrNull!) ? {...now, bytesOrNull: before.bytesOrNull} : now;
        } catch (error) {
            console.warn(`${path} could not be read: ${errorText(error)}`);
            return before ?? unread;
        }
    }

    private async isReallyCalled(path: string): Promise<boolean> {
        for (const each of withParents(path)) if (!this.isKnown(each) && !await this.folder.isSpelled(each)) return false;
        return true;
    }

    private isKnown(path: string): boolean {
        return this.files.has(path) || this.folders.has(path);
    }

    private isInSeparateFolder(path: string): boolean {
        return withParents(path).slice(0, -1).some(folder => this.files.has(folder + SEPARATOR + PROJECT_MANIFEST_FILE));
    }

    private async requireOnlyKnownIn(path: string): Promise<void> {
        if (!this.folders.has(path)) return;
        const unknown = await this.folder.firstUnknownIn(path, inside => this.isKnown(inside));
        if (unknown !== undefined) throw new FolderHoldsMoreError(path, unknown);
    }

    private async keepEntry({path, bytesOrNullForFolder}: StoredEntry, mayBeUndone: boolean): Promise<UndoStep> {
        if (bytesOrNullForFolder === null) {
            const isNew = !this.folders.has(path);
            await this.folder.makeFolder(path);
            this.folders.add(path);
            return async () => {
                if (isNew) await this.removeKnown(path);
            };
        }
        const before = this.files.get(path), formerBytes = before === undefined || !mayBeUndone ? undefined : before.bytesOrNull ?? await this.bytesOf(path);
        const now = await this.folder.write(path, bytesOrNullForFolder, before ?? null);
        this.noteWritten(path, now);
        return async () => {
            if (before === undefined) await this.removeKnown(path);
            else if (formerBytes !== undefined) this.noteWritten(path, await this.folder.write(path, formerBytes, now));
        };
    }

    private async removeEntry(path: string, mayBeUndone: boolean): Promise<UndoStep> {
        const file = this.files.get(path), isFolder = this.folders.has(path);
        const bytes = file === undefined || !mayBeUndone ? undefined : file.bytesOrNull ?? await this.bytesOf(path);
        await this.removeKnown(path);
        return async () => {
            if (isFolder) await this.keepEntry(folderEntry(path), false);
            if (bytes !== undefined) this.noteWritten(path, await this.folder.write(path, bytes, null));
        };
    }

    private noteWritten(path: string, file: KnownFile): void {
        this.files.set(path, isHeldInMemory(path, file.size) ? file : {...file, bytesOrNull: null});
    }

    private async removeKnown(path: string): Promise<void> {
        const file = this.files.get(path);
        if (file !== undefined) await this.folder.remove(path, file);
        else if (this.folders.has(path)) await this.folder.removeEmptyFolder(path);
        this.files.delete(path);
        this.folders.delete(path);
    }

    private async takeBack(undo: readonly [string, UndoStep][], cause: unknown): Promise<void> {
        const stuck: string[] = [];
        for (const [path, step] of [...undo].reverse()) await step().catch(() => stuck.push(path));
        if (stuck.length > 0) throw new FolderPartlyChangedError(errorText(cause), stuck);
    }
}
