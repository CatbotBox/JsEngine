import type {ProjectEntry, ProjectFileChange, ProjectFileSystem} from "../project/projectFileSystem";
import {plannedUpdates} from "../project/projectFileMoves";
import type {FileMove, MoveFilesRequest, MoveFilesResult} from "../project/projectFileMoves";
import {filesUnder, fileUsesIn, mayNameProjectFiles} from "../project/projectFileUses";
import type {ProjectFileContents, ProjectFileUses, UnsavedEdits} from "../project/projectFileUses";
import {projectFileVersionOf, throwIfVersionDiffers} from "../project/projectFileVersions";
import type {ProjectFileVersion} from "../project/projectFileVersions";

const PATH_SEPARATOR = "/";
const NO_SIZE = 0;
const NO_MTIME_MS = 0;
const DEFAULT_ROOT_LABEL = "memory";

function inside(root: string, path: string): boolean {
    return path === root || path.startsWith(root + PATH_SEPARATOR);
}

export class MemoryProjectTree implements ProjectFileSystem {
    public readonly files = new Map<string, Uint8Array>();
    public readonly directories = new Set<string>();
    public readonly otherProjects = new Set<string>();
    public readonly log: string[] = [];
    public unsavedEdits: readonly UnsavedEdits[] = [];
    private readonly listeners = new Set<(change: ProjectFileChange) => void>();

    public constructor(public readonly rootLabel: string = DEFAULT_ROOT_LABEL) {
    }

    public async list(): Promise<readonly ProjectEntry[]> {
        return [
            ...[...this.directories].map((path): ProjectEntry => ({path, kind: "directory", size: NO_SIZE, mtimeMs: NO_MTIME_MS, ...this.otherProjects.has(path) ? {isOtherProject: true} : {}})),
            ...[...this.files].map(([path, contents]): ProjectEntry => ({path, kind: "file", size: contents.length, mtimeMs: NO_MTIME_MS})),
        ];
    }

    public async read(path: string): Promise<Uint8Array> {
        const contents = this.files.get(path);
        if (contents === undefined) throw new Error(`no file ${path}`);
        return contents;
    }

    public async readText(path: string): Promise<string> {
        return new TextDecoder().decode(await this.read(path));
    }

    public text(path: string): string | undefined {
        const contents = this.files.get(path);
        return contents === undefined ? undefined : new TextDecoder().decode(contents);
    }

    public json(path: string): unknown {
        const text = this.text(path);
        return text === undefined ? undefined : JSON.parse(text);
    }

    public put(path: string, contents: Uint8Array | string): void {
        this.addParents(path);
        this.files.set(path, typeof contents === "string" ? new TextEncoder().encode(contents) : contents);
    }

    public async write(path: string, contents: Uint8Array | string, expectedVersion?: ProjectFileVersion): Promise<void> {
        if (expectedVersion !== undefined) {
            const current = this.files.get(path);
            throwIfVersionDiffers(path, current === undefined ? null : await projectFileVersionOf(current), expectedVersion);
        }
        this.log.push(`write ${path}`);
        this.put(path, contents);
    }

    public async remove(path: string): Promise<void> {
        this.log.push(`remove ${path}`);
        if (!this.files.has(path) && !this.directories.has(path)) throw new Error(`no ${path}`);
        for (const file of [...this.files.keys()]) if (inside(path, file)) this.files.delete(file);
        for (const directory of [...this.directories]) if (inside(path, directory)) this.directories.delete(directory);
    }

    public async move(request: MoveFilesRequest): Promise<MoveFilesResult> {
        for (const {from, to} of request.moves) {
            if (!this.files.has(from) && !this.directories.has(from)) throw new Error(`no ${from}`);
            if (this.files.has(to) || this.directories.has(to)) throw new Error(`${to} already exists`);
        }
        const planned = await plannedUpdates([...this.files.keys()], this.filesNamingPaths(), request);
        for (const {path, after} of planned) {
            this.log.push(`update ${path}`);
            this.files.set(path, after);
        }
        for (const move of request.moves) this.moveOne(move);
        return {updated: planned.map(({updated}) => updated)};
    }

    private filesNamingPaths(): ProjectFileContents[] {
        return [...this.files].flatMap(([path, contents]) => mayNameProjectFiles(path) ? [{path, contents}] : []);
    }

    private moveOne({from, to}: FileMove): void {
        this.log.push(`rename ${from} ${to}`);
        const moved = (path: string): string => to + path.slice(from.length);
        for (const [file, contents] of [...this.files]) {
            if (!inside(from, file)) continue;
            this.files.delete(file);
            this.files.set(moved(file), contents);
        }
        for (const directory of [...this.directories]) {
            if (!inside(from, directory)) continue;
            this.directories.delete(directory);
            this.directories.add(moved(directory));
        }
        this.addParents(to);
    }

    public async makeDirectory(path: string): Promise<void> {
        this.log.push(`mkdir ${path}`);
        this.addParents(path);
        this.directories.add(path);
    }

    public async usesOf(paths: readonly string[]): Promise<ProjectFileUses> {
        return {...await fileUsesIn(this.filesNamingPaths(), filesUnder(paths, [...this.files.keys()])), unsavedEdits: this.unsavedEdits};
    }

    public onChange(listener: (change: ProjectFileChange) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    public announce(paths: readonly string[]): void {
        for (const listener of [...this.listeners]) listener({paths});
    }

    private addParents(path: string): void {
        const parts = path.split(PATH_SEPARATOR);
        for (let end = 1; end < parts.length; end++) this.directories.add(parts.slice(0, end).join(PATH_SEPARATOR));
    }
}

export function projectTreeOf(files: Readonly<Record<string, Uint8Array | string>>): MemoryProjectTree {
    const tree = new MemoryProjectTree();
    for (const [path, contents] of Object.entries(files)) tree.put(path, contents);
    return tree;
}
