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
    public constructor(private readonly fileSystem: MemoryFileSystem, public readonly folder: string, private readonly nowMs: () => number) {
    }

    public list(): ProjectEntry[] {
        return this.entriesUnder(PROJECT_ROOT).sort(byPath);
    }

    public read(path: string): Uint8Array<ArrayBuffer> {
        const place = this.placeOf(path);
        if (!this.fileSystem.isFile(place)) throw new HttpError(HTTP_NOT_FOUND, `${path} is not a file in the project`);
        return this.fileSystem.readBytes(place);
    }

    public textOrNone(path: string): string | undefined {
        const place = this.placeOf(path);
        return this.fileSystem.isFile(place) ? this.fileSystem.readText(place) : undefined;
    }

    public async write(path: string, contents: Uint8Array, expectedVersion: ProjectFileVersion | undefined): Promise<void> {
        const place = this.placeOf(path);
        await this.requireVersion(path, expectedVersion);
        if (this.fileSystem.isFolder(place)) throw new HttpError(HTTP_CONFLICT, `${path} is a folder`);
        this.fileSystem.write(place, contents, this.nowMs());
    }

    public async remove(path: string, expectedVersion: ProjectFileVersion | undefined): Promise<readonly string[]> {
        const place = this.placeOf(path);
        await this.requireVersion(path, expectedVersion);
        if (!this.fileSystem.exists(place)) throw new HttpError(HTTP_NOT_FOUND, `${path} does not exist in the project`);
        const removed = [path, ...filesUnder([path], this.filePaths())];
        this.fileSystem.remove(place);
        return [...new Set(removed)];
    }

    public makeFolder(path: string): void {
        this.fileSystem.makeFolder(this.placeOf(path));
    }

    public async usesOf(paths: readonly string[]): Promise<ProjectFileUses> {
        return {...await fileUsesIn(this.filesNamingPaths(), filesUnder(paths, this.filePaths())), unsavedEdits: []};
    }

    public async move(request: MoveFilesRequest): Promise<MoveFilesResult> {
        for (const {from, to} of request.moves) {
            const placeFrom = this.placeOf(from), placeTo = this.placeOf(to);
            if (!this.fileSystem.exists(placeFrom)) throw new HttpError(HTTP_NOT_FOUND, `${from} does not exist in the project`);
            if (this.fileSystem.exists(placeTo)) throw new HttpError(HTTP_CONFLICT, `${to} already exists`);
            if (placeTo.startsWith(placeFrom + SEPARATOR)) throw new HttpError(HTTP_BAD_REQUEST, `cannot move ${from} into itself`);
        }
        if (new Set(request.moves.map(({to}) => to)).size < request.moves.length) throw new HttpError(HTTP_BAD_REQUEST, "two files or folders cannot get the same name");
        const planned = await plannedUpdates(this.filePaths(), this.filesNamingPaths(), request);
        for (const {path, after} of planned) this.fileSystem.write(this.placeOf(path), after, this.nowMs());
        for (const entry of this.list()) {
            const moved = movedPath(entry.path, request.moves);
            if (moved === entry.path) continue;
            if (entry.kind === "directory") this.makeFolder(moved);
            else this.fileSystem.write(this.placeOf(moved), this.read(entry.path), entry.mtimeMs);
        }
        for (const {from} of request.moves) this.fileSystem.remove(this.placeOf(from));
        return {updated: planned.map(({updated}) => updated)};
    }

    public placeOf(path: string): string {
        const inside = projectRelativePath(path);
        if (inside === undefined) throw new HttpError(HTTP_BAD_REQUEST, `${JSON.stringify(path)} is not a path inside the project folder`);
        return join(this.folder, inside);
    }

    private async requireVersion(path: string, expectedVersion: ProjectFileVersion | undefined): Promise<void> {
        if (expectedVersion === undefined) return;
        const place = this.placeOf(path);
        throwIfVersionDiffers(path, this.fileSystem.isFile(place) ? await projectFileVersionOf(this.fileSystem.readBytes(place)) : null, expectedVersion);
    }

    private entriesUnder(folder: string): ProjectEntry[] {
        return this.fileSystem.entriesOf(join(this.folder, folder)).flatMap((entry): ProjectEntry[] => {
            const path = folder === PROJECT_ROOT ? entry.name : folder + SEPARATOR + entry.name, place = join(this.folder, path);
            if (entry.isFile()) return [{path, kind: "file", size: this.fileSystem.readBytes(place).length, mtimeMs: this.fileSystem.writtenAtMs(place)}];
            if (!entry.isDirectory() || FOLDERS_NOT_LISTED.has(entry.name)) return [];
            const isOtherProject = this.fileSystem.isFile(join(place, PROJECT_MANIFEST_FILE));
            const listed: ProjectEntry = {path, kind: "directory", size: DIRECTORY_SIZE, mtimeMs: 0, ...isOtherProject ? {isOtherProject} : {}};
            return isOtherProject ? [listed] : [listed, ...this.entriesUnder(path)];
        });
    }

    private filePaths(): string[] {
        return this.list().filter(entry => entry.kind === "file").map(entry => entry.path);
    }

    private filesNamingPaths(): ProjectFileContents[] {
        return this.filePaths().filter(mayNameProjectFiles).map(path => ({path, contents: this.read(path)}));
    }
}
