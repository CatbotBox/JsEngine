import type {FileMove, MoveFilesRequest, MoveFilesResult} from "./projectFileMoves";
import type {ProjectFileUses} from "./projectFileUses";
import type {ProjectFileVersion} from "./projectFileVersions";

export type ProjectEntryKind = "file" | "directory";

export interface ProjectEntry {
    readonly path: string;
    readonly kind: ProjectEntryKind;
    readonly size: number;
    readonly mtimeMs: number;
    readonly isOtherProject?: boolean;
}

export interface ProjectFileChange {
    readonly paths: readonly string[];
    readonly moves?: readonly FileMove[];
}

export interface ProjectFileSystem {
    readonly rootLabel: string;

    list(): Promise<readonly ProjectEntry[]>;

    read(path: string): Promise<Uint8Array>;

    readText(path: string): Promise<string>;

    write(path: string, contents: Uint8Array | string, expectedVersion?: ProjectFileVersion): Promise<void>;

    remove(path: string): Promise<void>;

    move(request: MoveFilesRequest): Promise<MoveFilesResult>;

    makeDirectory(path: string): Promise<void>;

    usesOf(paths: readonly string[]): Promise<ProjectFileUses>;

    onChange(listener: (change: ProjectFileChange) => void): () => void;

    openExternally?(path: string): Promise<void>;

    showInFolder?(path: string): Promise<void>;
}
