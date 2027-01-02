export type FolderAccess = "granted" | "denied" | "prompt";

export interface FolderAccessMode {
    readonly mode: "read" | "readwrite";
}

export interface MakeMissing {
    readonly create?: boolean;
}

export interface DiskFileContents {
    readonly size: number;
    readonly lastModified: number;

    arrayBuffer(): Promise<ArrayBuffer>;
}

export interface FileWriting {
    write(bytes: Uint8Array<ArrayBuffer>): Promise<void>;

    close(): Promise<void>;

    abort(): Promise<void>;
}

export interface FileHandle {
    readonly kind: "file";
    readonly name: string;

    getFile(): Promise<DiskFileContents>;

    createWritable(): Promise<FileWriting>;
}

export interface FolderHandle {
    readonly kind: "directory";
    readonly name: string;

    values(): AsyncIterable<FileHandle | FolderHandle>;

    getFileHandle(name: string, options?: MakeMissing): Promise<FileHandle>;

    getDirectoryHandle(name: string, options?: MakeMissing): Promise<FolderHandle>;

    removeEntry(name: string): Promise<void>;

    isSameEntry(other: FolderHandle): Promise<boolean>;

    queryPermission(mode: FolderAccessMode): Promise<FolderAccess>;

    requestPermission(mode: FolderAccessMode): Promise<FolderAccess>;
}

export const READ_AND_WRITE: FolderAccessMode = {mode: "readwrite"};
