import {errorText} from "../../engine/debugging/errorText";
import type {ProjectEntry} from "../project/projectFileSystem";
import {reversedMoves} from "../project/projectFileMoves";
import type {FileMove, MoveFilesRequest, MoveFilesResult, UpdatedFile} from "../project/projectFileMoves";
import type {ProjectFileUses} from "../project/projectFileUses";
import {projectFileBytes, projectFileVersionOf} from "../project/projectFileVersions";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import {isAncestorFolder, normalizeProjectPath, ROOT_FOLDER_PATH} from "./projectFiles";
import {PresenceCommand, StepNotPossibleError} from "./undoStack";
import type {UndoCommand, UndoContext} from "./undoStack";

export interface ProjectFileOperations {
    list(): Promise<readonly ProjectEntry[]>;

    read(path: string): Promise<Uint8Array>;

    write(path: string, contents: Uint8Array | string): Promise<void>;

    remove(path: string): Promise<void>;

    move(request: MoveFilesRequest): Promise<MoveFilesResult>;

    usesOf(paths: readonly string[]): Promise<ProjectFileUses>;

    makeDirectory(path: string): Promise<void>;
}

export interface SnapshotFile {
    readonly path: string;
    readonly contents: Uint8Array;
}

export interface FileTreeSnapshot {
    readonly path: string;
    readonly directories: readonly string[];
    readonly files: readonly SnapshotFile[];
}

export class FileRestoreConflictError extends Error {
    public override readonly name = "FileRestoreConflictError";

    public constructor(path: string) {
        super(`${path} already exists, so this step cannot be undone or redone`);
    }
}

export class MissingFileError extends Error {
    public override readonly name = "MissingFileError";

    public constructor(path: string) {
        super(`${path} no longer exists in the project`);
    }
}

export class FileChangedError extends Error {
    public override readonly name = "FileChangedError";

    public constructor(path: string) {
        super(`${path} changed since this step, so it cannot be undone or redone`);
    }
}

const PATH_SEPARATOR = "/";

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

function isInsideTree(root: string, path: string): boolean {
    return path === root || path.startsWith(root + PATH_SEPARATOR);
}

function byDepth(a: string, b: string): number {
    return a.split(PATH_SEPARATOR).length - b.split(PATH_SEPARATOR).length || a.localeCompare(b);
}

export function entriesInTree(entries: readonly ProjectEntry[], path: string): ProjectEntry[] {
    const root = normalizeProjectPath(path);
    if (root === ROOT_FOLDER_PATH) throw new Error("The project folder itself cannot be captured");
    return entries.filter(entry => isInsideTree(root, normalizeProjectPath(entry.path)));
}

export function treeSizeBytes(entries: readonly ProjectEntry[], path: string): number {
    return entriesInTree(entries, path).reduce((total, entry) => total + (entry.kind === "file" ? entry.size : 0), 0);
}

export async function captureFileTree(files: Pick<ProjectFileOperations, "list" | "read">, path: string): Promise<FileTreeSnapshot> {
    const root = normalizeProjectPath(path);
    const inside = entriesInTree(await files.list(), root);
    if (inside.length === 0) throw new MissingFileError(root);
    const directories = inside.filter(entry => entry.kind === "directory").map(entry => normalizeProjectPath(entry.path)).sort(byDepth);
    const filePaths = inside.filter(entry => entry.kind === "file").map(entry => normalizeProjectPath(entry.path)).sort(byDepth);
    const captured: SnapshotFile[] = [];
    for (const filePath of filePaths) captured.push({path: filePath, contents: await files.read(filePath)});
    return {path: root, directories, files: captured};
}

export function relocatedSnapshot(snapshot: FileTreeSnapshot, path: string): FileTreeSnapshot {
    const target = normalizeProjectPath(path);
    const relocate = (inside: string): string => target + inside.slice(snapshot.path.length);
    return {
        path: target,
        directories: snapshot.directories.map(relocate),
        files: snapshot.files.map(file => ({path: relocate(file.path), contents: file.contents})),
    };
}

function bytesOf(contents: string | Uint8Array): Uint8Array {
    return typeof contents === "string" ? new TextEncoder().encode(contents) : contents;
}

export function newFileSnapshot(path: string, contents: string | Uint8Array): FileTreeSnapshot {
    const normalized = normalizeProjectPath(path);
    return {path: normalized, directories: [], files: [{path: normalized, contents: bytesOf(contents)}]};
}

export function newFolderSnapshot(path: string): FileTreeSnapshot {
    const normalized = normalizeProjectPath(path);
    return {path: normalized, directories: [normalized], files: []};
}

export async function restoreFileTree(files: ProjectFileOperations, snapshot: FileTreeSnapshot): Promise<void> {
    const existing = (await files.list()).map(entry => normalizeProjectPath(entry.path));
    if (existing.some(path => isInsideTree(snapshot.path, path))) throw new FileRestoreConflictError(snapshot.path);
    for (const directory of snapshot.directories) await files.makeDirectory(directory);
    for (const file of snapshot.files) await files.write(file.path, file.contents);
}

export function topmostPaths(paths: readonly string[]): string[] {
    const normalized = [...new Set(paths.map(normalizeProjectPath))].filter(path => path !== ROOT_FOLDER_PATH);
    return normalized.filter(path => !normalized.some(other => other !== path && isAncestorFolder(other, path)));
}

export interface FileOperationObserver {
    moved(from: string, to: string): void;

    removed(path: string): void;

    written(path: string, version: ProjectFileVersion): void;

    updated(paths: readonly string[]): Promise<void>;

    changed(): void;
}

export class ObservedProjectFiles implements ProjectFileOperations {
    public constructor(private readonly files: () => ProjectFileOperations, private readonly observer: FileOperationObserver) {
    }

    public list(): Promise<readonly ProjectEntry[]> {
        return this.files().list();
    }

    public read(path: string): Promise<Uint8Array> {
        return this.files().read(path);
    }

    public async write(path: string, contents: Uint8Array | string): Promise<void> {
        const bytes = projectFileBytes(contents);
        const version = await projectFileVersionOf(bytes);
        await this.files().write(path, bytes);
        this.observer.written(normalizeProjectPath(path), version);
        this.observer.changed();
    }

    public async remove(path: string): Promise<void> {
        await this.files().remove(path);
        this.observer.removed(normalizeProjectPath(path));
        this.observer.changed();
    }

    public async move(request: MoveFilesRequest): Promise<MoveFilesResult> {
        const moves = request.moves.map(({from, to}) => ({from: normalizeProjectPath(from), to: normalizeProjectPath(to)}));
        const result = await this.files().move({...request, moves});
        for (const {from, to} of moves) this.observer.moved(from, to);
        await this.observer.updated(result.updated.map(({path}) => path));
        this.observer.changed();
        return result;
    }

    public usesOf(paths: readonly string[]): Promise<ProjectFileUses> {
        return this.files().usesOf(paths);
    }

    public async makeDirectory(path: string): Promise<void> {
        await this.files().makeDirectory(path);
        this.observer.changed();
    }
}

export interface MoveSteps {
    readonly updatedOrNone?: readonly UpdatedFile[];
    readonly problemOf?: (moves: readonly FileMove[]) => Promise<string | undefined>;
}

export class FileMoveCommand implements UndoCommand {
    public constructor(public readonly label: string, private readonly moves: readonly FileMove[], private steps: MoveSteps = {}) {
    }

    public undo({files}: UndoContext): Promise<void> {
        return this.move(files, reversedMoves(this.moves));
    }

    public redo({files}: UndoContext): Promise<void> {
        return this.move(files, this.moves);
    }

    private async move(files: ProjectFileOperations, moves: readonly FileMove[]): Promise<void> {
        const {updatedOrNone, problemOf} = this.steps, problem = await problemOf?.(moves);
        if (problem !== undefined) throw new StepNotPossibleError(problem);
        try {
            const {updated} = await files.move(updatedOrNone === undefined ? {moves} : {moves, updates: {left: updatedOrNone}});
            if (updatedOrNone !== undefined) this.steps = {...this.steps, updatedOrNone: updated};
        } catch (error) {
            throw new StepNotPossibleError(errorText(error));
        }
    }
}

export class FileContentsCommand implements UndoCommand {
    public constructor(public readonly label: string, public readonly path: string, public readonly before: Uint8Array, public readonly after: Uint8Array) {
    }

    public undo(context: UndoContext): Promise<void> {
        return this.replace(context.files, this.after, this.before);
    }

    public redo(context: UndoContext): Promise<void> {
        return this.replace(context.files, this.before, this.after);
    }

    private async replace(files: ProjectFileOperations, expected: Uint8Array, replacement: Uint8Array): Promise<void> {
        let current: Uint8Array;
        try {
            current = await files.read(this.path);
        } catch {
            throw new MissingFileError(this.path);
        }
        if (!sameBytes(current, expected)) throw new FileChangedError(this.path);
        await files.write(this.path, replacement);
    }
}

export async function writeFileForUndo(files: ProjectFileOperations, label: string, path: string, contents: string | Uint8Array): Promise<UndoCommand> {
    const normalized = normalizeProjectPath(path);
    const existed = (await files.list()).some(entry => entry.kind === "file" && normalizeProjectPath(entry.path) === normalized);
    const before = existed ? (await files.read(normalized)).slice() : undefined;
    const after = bytesOf(contents);
    await files.write(normalized, after);
    return before === undefined ? new FileExistenceCommand(label, [newFileSnapshot(normalized, after)], true) : new FileContentsCommand(label, normalized, before, after);
}

export class FileExistenceCommand extends PresenceCommand {
    public constructor(label: string, private trees: readonly FileTreeSnapshot[], presentAfter: boolean) {
        super(label, presentAfter);
    }

    protected async remove({files}: UndoContext): Promise<void> {
        const current: FileTreeSnapshot[] = [];
        for (const tree of this.trees) current.push(await captureFileTree(files, tree.path));
        for (const tree of current) await files.remove(tree.path);
        this.trees = current;
    }

    protected async add({files}: UndoContext): Promise<void> {
        for (const tree of this.trees) await restoreFileTree(files, tree);
    }
}
