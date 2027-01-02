import {join} from "path";
import {HttpError} from "../../editor/desktop/httpError";
import {movedPath, plannedUpdates} from "../../editor/project/projectFileMoves";
import type {MoveFilesRequest, MoveFilesResult} from "../../editor/project/projectFileMoves";
import type {ProjectEntry} from "../../editor/project/projectFileSystem";
import {filesUnder, fileUsesIn, mayNameProjectFiles} from "../../editor/project/projectFileUses";
import type {ProjectFileContents, ProjectFileUses} from "../../editor/project/projectFileUses";
import {projectFileVersionOf, throwIfVersionDiffers} from "../../editor/project/projectFileVersions";
import type {ProjectFileVersion} from "../../editor/project/projectFileVersions";
import {HTTP_NOT_FOUND} from "../../editor/project/projectServerApi";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {projectRelativePath} from "../../engine/project/projectPaths";
import type {MemoryFileSystem} from "../files/memoryFileSystem";
import type {EntryChanges, ShownChanges, ShownEntry, StoredEntry} from "./projectStore";

export interface ProjectKeeping {
    keep(changes: EntryChanges): Promise<void>;

    bytesElsewhere(path: string): Promise<Uint8Array<ArrayBuffer>>;
}

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const SEPARATOR = "/";
const DIRECTORY_SIZE = 0;
const PROJECT_ROOT = "";
const FOLDERS_NOT_LISTED: ReadonlySet<string> = new Set([".git", "node_modules", ".jsengine"]);

function byPath(a: ProjectEntry, b: ProjectEntry): number {
    return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

export class InPageProjectFiles {
    public constructor(private readonly fileSystem: MemoryFileSystem, public readonly folder: string, private readonly nowMs: () => number, private readonly keeping: ProjectKeeping) {
    }

    public mount(entries: readonly ShownEntry[]): void {
        if (this.fileSystem.exists(this.folder)) this.fileSystem.remove(this.folder);
        this.fileSystem.makeFolder(this.folder);
        this.show({written: entries, removed: []});
    }

    public show({written, removed}: ShownChanges): void {
        for (const path of removed) if (this.fileSystem.exists(this.placeOf(path))) this.fileSystem.remove(this.placeOf(path));
        for (const entry of written) {
            const place = this.placeOf(entry.path);
            if ("sizeOnDisk" in entry) this.fileSystem.noteFileElsewhere(place, entry.sizeOnDisk, entry.writtenAtMs);
            else if (entry.bytesOrNullForFolder === null) this.fileSystem.makeFolder(place);
            else this.fileSystem.write(place, entry.bytesOrNullForFolder, entry.writtenAtMs);
        }
    }

    public unmount(): void {
        if (this.fileSystem.exists(this.folder)) this.fileSystem.remove(this.folder);
    }

    public list(): ProjectEntry[] {
        return this.entriesUnder(PROJECT_ROOT).sort(byPath);
    }

    public async read(path: string): Promise<Uint8Array<ArrayBuffer>> {
        const place = this.placeOf(path);
        if (!this.fileSystem.isFile(place)) throw new HttpError(HTTP_NOT_FOUND, `${path} is not a file in the project`);
        return this.fileSystem.isHeld(place) ? this.fileSystem.readBytes(place) : await this.keeping.bytesElsewhere(this.insidePath(path));
    }

    public entriesIn(folder: string): ShownEntry[] {
        const place = this.placeOf(folder);
        return this.fileSystem.isFolder(place) ? this.entriesUnder(folder).map(({path, kind, size, mtimeMs}) => {
            if (kind === "directory") return {path, bytesOrNullForFolder: null, writtenAtMs: mtimeMs};
            return this.fileSystem.isHeld(this.placeOf(path)) ? {path, bytesOrNullForFolder: this.fileSystem.readBytes(this.placeOf(path)), writtenAtMs: mtimeMs} : {path, sizeOnDisk: size, writtenAtMs: mtimeMs};
        }) : [];
    }

    public async versionOrNull(path: string): Promise<ProjectFileVersion | null> {
        return this.fileSystem.isFile(this.placeOf(path)) ? await projectFileVersionOf(await this.read(path)) : null;
    }

    public textOrNone(path: string): string | undefined {
        const place = this.placeOf(path);
        return this.fileSystem.isFile(place) ? this.fileSystem.readText(place) : undefined;
    }

    public async write(path: string, contents: Uint8Array, expectedVersion: ProjectFileVersion | undefined): Promise<void> {
        const place = this.placeOf(path);
        await this.requireVersion(path, expectedVersion);
        if (this.fileSystem.isFolder(place)) throw new HttpError(HTTP_CONFLICT, `${path} is a folder`);
        await this.change({written: [...this.missingFoldersOf(path), this.entry(path, contents)], removed: []});
    }

    public async remove(path: string, expectedVersion: ProjectFileVersion | undefined): Promise<readonly string[]> {
        const place = this.placeOf(path);
        await this.requireVersion(path, expectedVersion);
        if (!this.fileSystem.exists(place)) throw new HttpError(HTTP_NOT_FOUND, `${path} does not exist in the project`);
        const removed = [path, ...this.list().map(entry => entry.path).filter(each => each.startsWith(path + SEPARATOR))];
        await this.change({written: [], removed});
        return removed;
    }

    public async makeFolder(path: string): Promise<void> {
        this.placeOf(path);
        await this.change({written: [...this.missingFoldersOf(path), {path, bytesOrNullForFolder: null, writtenAtMs: this.nowMs()}], removed: []});
    }

    public async usesOf(paths: readonly string[]): Promise<ProjectFileUses> {
        return {...await fileUsesIn(await this.filesNamingPaths(), filesUnder(paths, this.filePaths())), unsavedEdits: []};
    }

    public async move(request: MoveFilesRequest): Promise<MoveFilesResult> {
        for (const {from, to} of request.moves) {
            const placeFrom = this.placeOf(from), placeTo = this.placeOf(to);
            if (!this.fileSystem.exists(placeFrom)) throw new HttpError(HTTP_NOT_FOUND, `${from} does not exist in the project`);
            if (this.fileSystem.exists(placeTo)) throw new HttpError(HTTP_CONFLICT, `${to} already exists`);
            if (placeTo.startsWith(placeFrom + SEPARATOR)) throw new HttpError(HTTP_BAD_REQUEST, `cannot move ${from} into itself`);
        }
        if (new Set(request.moves.map(({to}) => to)).size < request.moves.length) throw new HttpError(HTTP_BAD_REQUEST, "two files or folders cannot get the same name");
        const planned = await plannedUpdates(this.filePaths(), await this.filesNamingPaths(), request);
        const texts = new Map(planned.map(({path, after}) => [path, after])), removed: string[] = [], written: StoredEntry[] = [];
        for (const {path, kind, mtimeMs} of this.list()) {
            const moved = movedPath(path, request.moves), changed = texts.get(path);
            if (moved === path && changed === undefined) continue;
            if (moved !== path) removed.push(path);
            if (kind === "directory") written.push({path: moved, bytesOrNullForFolder: null, writtenAtMs: mtimeMs});
            else written.push(changed === undefined ? {path: moved, bytesOrNullForFolder: await this.read(path), writtenAtMs: mtimeMs} : this.entry(moved, changed));
        }
        await this.change({written: [...request.moves.flatMap(({to}) => this.missingFoldersOf(to)), ...written], removed});
        return {updated: planned.map(({updated}) => updated)};
    }

    public placeOf(path: string): string {
        return join(this.folder, this.insidePath(path));
    }

    private insidePath(path: string): string {
        const inside = projectRelativePath(path);
        if (inside === undefined) throw new HttpError(HTTP_BAD_REQUEST, `${JSON.stringify(path)} is not a path inside the project folder`);
        return inside;
    }

    private async change(changes: EntryChanges): Promise<void> {
        await this.keeping.keep(changes);
        this.show(changes);
    }

    private entry(path: string, contents: Uint8Array): StoredEntry {
        return {path: this.insidePath(path), bytesOrNullForFolder: contents.slice(), writtenAtMs: this.nowMs()};
    }

    private missingFoldersOf(path: string): StoredEntry[] {
        const names = this.insidePath(path).split(SEPARATOR).slice(0, -1);
        return names.map((_, index) => names.slice(0, index + 1).join(SEPARATOR))
            .filter(folder => !this.fileSystem.exists(this.placeOf(folder)))
            .map(folder => ({path: folder, bytesOrNullForFolder: null, writtenAtMs: this.nowMs()}));
    }

    private async requireVersion(path: string, expectedVersion: ProjectFileVersion | undefined): Promise<void> {
        if (expectedVersion === undefined) return;
        throwIfVersionDiffers(path, await this.versionOrNull(path), expectedVersion);
    }

    private entriesUnder(folder: string): ProjectEntry[] {
        return this.fileSystem.entriesOf(join(this.folder, folder)).flatMap((entry): ProjectEntry[] => {
            const path = folder === PROJECT_ROOT ? entry.name : folder + SEPARATOR + entry.name, place = join(this.folder, path);
            if (entry.isFile()) return [{path, kind: "file", size: this.fileSystem.sizeOf(place), mtimeMs: this.fileSystem.writtenAtMs(place)}];
            if (!entry.isDirectory() || FOLDERS_NOT_LISTED.has(entry.name)) return [];
            const isOtherProject = this.fileSystem.isFile(join(place, PROJECT_MANIFEST_FILE));
            const listed: ProjectEntry = {path, kind: "directory", size: DIRECTORY_SIZE, mtimeMs: 0, ...isOtherProject ? {isOtherProject} : {}};
            return isOtherProject ? [listed] : [listed, ...this.entriesUnder(path)];
        });
    }

    private filePaths(): string[] {
        return this.list().filter(entry => entry.kind === "file").map(entry => entry.path);
    }

    private async filesNamingPaths(): Promise<ProjectFileContents[]> {
        return await Promise.all(this.filePaths().filter(mayNameProjectFiles).map(async path => ({path, contents: await this.read(path)})));
    }
}
