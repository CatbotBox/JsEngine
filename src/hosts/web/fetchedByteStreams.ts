export interface ByteStreamReader {
    read(): Promise<{readonly done: boolean, readonly value?: Uint8Array}>;
}

export interface ByteStream {
    getReader(): ByteStreamReader;
}

export interface FetchedFile {
    readonly ok: boolean;
    readonly status: number;
    arrayBuffer(): Promise<ArrayBuffer>;
    readonly body?: ByteStream | null;
}

export interface FetchFileOptions {
    readonly cache?: "no-cache";
}

export type FetchFile = (url: string, options?: FetchFileOptions) => Promise<FetchedFile>;

interface GunzipStream {
    readonly writable: {
        getWriter(): {
            write(chunk: Uint8Array): Promise<void>;
            close(): Promise<void>;
            abort(reason?: unknown): Promise<void>;
        };
    };
    readonly readable: ByteStream;
}

export function createGunzip(path: string): GunzipStream {
    const Decompression = (globalThis as unknown as {DecompressionStream?: new (format: "gzip") => GunzipStream}).DecompressionStream;
    if (Decompression === undefined) throw new Error(`${path} is shipped gzip-compressed and this host has no DecompressionStream`);
    return new Decompression("gzip");
}

export async function forEachChunk(response: FetchedFile, onChunk: (chunk: Uint8Array) => Promise<void>): Promise<void> {
    if (response.body === undefined || response.body === null) {
        await onChunk(new Uint8Array(await response.arrayBuffer()));
        return;
    }
    const reader = response.body.getReader();
    for (;;) {
        const {done, value} = await reader.read();
        if (done) return;
        if (value !== undefined && value.length > 0) await onChunk(value);
    }
}

export async function readStream(stream: ByteStream, size: number | undefined, path: string, onBytes?: (count: number) => void): Promise<Uint8Array> {
    const reader = stream.getReader();
    const target = size === undefined ? undefined : new Uint8Array(size);
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        if (value === undefined || value.length === 0) continue;
        if (target === undefined) chunks.push(value);
        else if (length + value.length <= target.length) target.set(value, length);
        length += value.length;
        onBytes?.(value.length);
    }
    if (target !== undefined) {
        if (length !== target.length) throw sizeMismatch(path, length, target.length);
        return target;
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return bytes;
}

export function sizeMismatch(what: string, actual: number, listed: number): Error {
    return new Error(`Preloaded ${what} is ${actual} bytes, the manifest lists ${listed}; rebuild the assets`);
}
