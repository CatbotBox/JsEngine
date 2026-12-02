export interface FileLike {
    readonly size: number;
    readonly lastModified: number;
    arrayBuffer(): Promise<ArrayBuffer>;
}

export interface WritableFileLike {
    write(data: Uint8Array | string): Promise<void>;
    close(): Promise<void>;
}

export interface FileHandleLike {
    readonly kind: "file";
    readonly name: string;
    getFile(): Promise<FileLike>;
    createWritable(): Promise<WritableFileLike>;
}

export interface HandleCreateOptions {
    readonly create?: boolean;
}

export interface HandleRemoveOptions {
    readonly recursive?: boolean;
}

export interface DirectoryHandleLike {
    readonly kind: "directory";
    readonly name: string;
    values(): AsyncIterable<FileHandleLike | DirectoryHandleLike>;
    getDirectoryHandle(name: string, options?: HandleCreateOptions): Promise<DirectoryHandleLike>;
    getFileHandle(name: string, options?: HandleCreateOptions): Promise<FileHandleLike>;
    removeEntry(name: string, options?: HandleRemoveOptions): Promise<void>;
}
