import {filesUnder, isProjectDataFile, namesAny, textOfFile, withRenamedPaths} from "./projectFileUses";
import type {ProjectFileContents, VersionedPath} from "./projectFileUses";
import {projectFileVersionOf} from "./projectFileVersions";
import type {ProjectFileVersion} from "./projectFileVersions";

export interface FileMove {
    readonly from: string;
    readonly to: string;
}

export interface UpdatedFile extends VersionedPath {
    readonly alreadyNamed: readonly number[];
}

export interface PathUpdates {
    readonly expectedOrAny?: readonly VersionedPath[];
    readonly left?: readonly UpdatedFile[];
}

export interface MoveFilesRequest {
    readonly moves: readonly FileMove[];
    readonly updates?: PathUpdates;
}

export interface MoveFilesResult {
    readonly updated: readonly UpdatedFile[];
}

export interface PlannedUpdate {
    readonly path: string;
    readonly before: Uint8Array;
    readonly after: Uint8Array;
    readonly updated: UpdatedFile;
}

const NONE = 0;

export const MOVE_REQUEST_PROBLEM = "a rename needs \"moves\", a list of {from, to} with the project paths of files or folders";

export const NOTHING_UPDATED: MoveFilesResult = {updated: []};

export class UsesChangedError extends Error {
    public constructor(public readonly path: string) {
        super(`${path} changed in the meantime; nothing was renamed or moved`);
        this.name = "UsesChangedError";
    }
}

function isFileMove(value: unknown): value is FileMove {
    const {from, to} = (value ?? {}) as Partial<FileMove>;
    return typeof from === "string" && typeof to === "string";
}

function isVersionedPath(value: unknown): value is VersionedPath {
    const {path, version} = (value ?? {}) as Partial<VersionedPath>;
    return typeof path === "string" && typeof version === "string";
}

function isUpdatedFile(value: unknown): value is UpdatedFile {
    return isVersionedPath(value) && Array.isArray((value as Partial<UpdatedFile>).alreadyNamed);
}

function isListOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is readonly T[] {
    return Array.isArray(value) && value.every(isItem);
}

function isPathUpdates({expectedOrAny, left}: PathUpdates): boolean {
    return (expectedOrAny === undefined || isListOf(expectedOrAny, isVersionedPath)) && (left === undefined || isListOf(left, isUpdatedFile));
}

export function isFileMoves(value: unknown): value is readonly FileMove[] {
    return isListOf(value, isFileMove);
}

export function isMoveFilesRequest(body: object): body is MoveFilesRequest {
    const {moves, updates} = body as Partial<MoveFilesRequest>;
    return isFileMoves(moves) && moves.length > NONE && (updates === undefined || (typeof updates === "object" && updates !== null && isPathUpdates(updates)));
}

export function reversedMoves(moves: readonly FileMove[]): FileMove[] {
    return moves.map(({from, to}) => ({from: to, to: from})).reverse();
}

export function movedPath(path: string, moves: readonly FileMove[]): string {
    const move = moves.find(({from}) => filesUnder([from], [path]).size > 0);
    return move === undefined ? path : move.to + path.slice(move.from.length);
}

function movedFiles(files: readonly string[], moves: readonly FileMove[]): Map<string, string> {
    return new Map([...filesUnder(moves.map(({from}) => from), files)].map(path => [path, movedPath(path, moves)]));
}

function throwIfUnexpected(found: ReadonlyMap<string, ProjectFileVersion>, expected: readonly VersionedPath[]): void {
    const versions = new Map(expected.map(({path, version}) => [path, version]));
    const changed = [...found.keys(), ...versions.keys()].find(path => found.get(path) !== versions.get(path));
    if (changed !== undefined) throw new UsesChangedError(changed);
}

export async function plannedUpdates(files: readonly string[], read: readonly ProjectFileContents[], {moves, updates}: MoveFilesRequest): Promise<PlannedUpdate[]> {
    if (updates === undefined) return [];
    const renamed = movedFiles(files, moves), names = new Set(renamed.keys()), planned: PlannedUpdate[] = [], found = new Map<string, ProjectFileVersion>();
    for (const {path, contents} of read) {
        if (!isProjectDataFile(path) || !namesAny(textOfFile(contents), names)) continue;
        const version = await projectFileVersionOf(contents), left = updates.left?.find(each => each.path === path && each.version === version)?.alreadyNamed ?? [];
        const {text, renamedCount, alreadyNamed} = withRenamedPaths(textOfFile(contents), renamed, left);
        if (renamedCount === NONE) continue;
        const after = new TextEncoder().encode(text);
        found.set(path, version);
        planned.push({path, before: contents, after, updated: {path: movedPath(path, moves), version: await projectFileVersionOf(after), alreadyNamed}});
    }
    if (updates.expectedOrAny !== undefined) throwIfUnexpected(found, updates.expectedOrAny);
    return planned;
}
