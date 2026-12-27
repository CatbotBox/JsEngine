import {gunzipSync} from "zlib";
import type {FileSource, FileStat} from "../../engine/platform";

const GZIP_PART_SUFFIX = ".gz.part";

const FIRST_PART = 0;

export function gzipPartPath(path: string, part: number): string {
    return `${path}${GZIP_PART_SUFFIX}${part}`;
}

export class GzipPartFiles implements FileSource {
    public constructor(private readonly files: FileSource) {
    }

    public exists(path: string): boolean {
        return this.files.exists(path) || this.isInParts(path);
    }

    public readBytes(path: string): Uint8Array {
        return this.isOnlyInParts(path) ? this.unzipped(path) : this.files.readBytes(path);
    }

    public readText(path: string): string {
        return this.isOnlyInParts(path) ? new TextDecoder().decode(this.unzipped(path)) : this.files.readText(path);
    }

    public stat(path: string): FileStat {
        if (this.files.stat === undefined) throw new Error(`the time of ${path} is unknown here`);
        if (!this.isOnlyInParts(path)) return this.files.stat(path);
        return {size: this.unzipped(path).length, mtimeMs: this.files.stat(gzipPartPath(path, FIRST_PART)).mtimeMs};
    }

    private isInParts(path: string): boolean {
        return this.files.exists(gzipPartPath(path, FIRST_PART));
    }

    private isOnlyInParts(path: string): boolean {
        return !this.files.exists(path) && this.isInParts(path);
    }

    private unzipped(path: string): Uint8Array {
        const parts: Uint8Array[] = [];
        for (let part = FIRST_PART; this.files.exists(gzipPartPath(path, part)); part++) parts.push(this.files.readBytes(gzipPartPath(path, part)));
        return new Uint8Array(gunzipSync(Buffer.concat(parts)));
    }
}
