import type {FileSource, FileStat} from "../../engine/platform/platform";
import {normalizePath} from "../../engine/platform/paths";
import {loadFetchingAsNeeded} from "../../engine/project/loadFetchingAsNeeded";
import {createGunzip, forEachChunk, readStream, sizeMismatch} from "./fetchedByteStreams";
import type {FetchFile, FetchFileOptions} from "./fetchedByteStreams";
import {NO_FILE_VERSIONS, OUTDATED_FILE_STATUS, OUTDATED_PAGE_TEXT, versionedUrl} from "./fileVersions";
import type {FileVersions} from "./fileVersions";

const HTTP_NOT_FOUND = 404;
const NO_PACKS: readonly PreloadPack[] = [];
const REVALIDATED: FetchFileOptions = {cache: "no-cache"};

export interface PreloadEntry {
    readonly path: string;
    readonly mtimeMs?: number;
    readonly size?: number;
    readonly statOnly?: boolean;
    readonly lazy?: boolean;
    readonly gzipParts?: readonly number[];
}

export interface ListedPreloadEntry extends PreloadEntry {
    readonly size: number;
}

export interface PreloadPack extends ListedPreloadEntry {
    readonly files: readonly {readonly path: string, readonly size: number, readonly offset: number}[];
}

export interface PreloadProgress {
    readonly loadedFiles: number;
    readonly totalFiles: number;
    readonly loadedBytes: number;
    readonly totalBytes: number;
}

export interface PreloadedFileSourceOptions {
    readonly baseUrl?: string;
    readonly fetch?: FetchFile;
}

interface PreloadedFile {
    readonly bytes: Uint8Array | undefined;
    readonly size: number;
    readonly mtimeMs: number | undefined;
    readonly pending?: PreloadEntry;
}

interface LazyLoad {
    done: Promise<void>;
    readonly totalBytes: number;
    loadedBytes: number;
    readonly listeners: Set<() => void>;
}

export class PreloadedFileSource implements FileSource {
    private readonly entries = new Map<string, PreloadedFile>();
    private readonly packOf = new Map<string, PreloadPack>();
    private readonly lazyLoads = new Map<string, LazyLoad>();
    private readonly versions = new Map<string, string>();
    private listsEveryFile = false;
    private readonly baseUrl: string;
    private readonly fetchFile: FetchFile;
    private missRecorder: string[] | undefined;

    public constructor(options: PreloadedFileSourceOptions = {}) {
        this.baseUrl = options.baseUrl ?? "";
        this.fetchFile = options.fetch ?? ((url, fetchOptions) => (globalThis as unknown as {fetch: FetchFile}).fetch(url, fetchOptions));
    }

    public urlFor(path: string): string {
        return this.baseUrl + encodeURI(normalizePath(path));
    }

    public useVersions(versionsOfEveryFile: FileVersions): void {
        this.addVersions(versionsOfEveryFile);
        this.listsEveryFile = true;
    }

    public async preload(entries: readonly (string | PreloadEntry)[], onProgress?: (progress: PreloadProgress) => void): Promise<void> {
        const fetched: PreloadEntry[] = [];
        for (const listed of entries) {
            const entry = typeof listed === "string" ? {path: listed} : listed;
            if (entry.lazy === true && entry.statOnly !== true) this.registerLazy(entry);
            else fetched.push(entry);
        }
        const totalBytes = fetched.reduce((sum, entry) => sum + transferBytesOf(entry), 0);
        let loadedFiles = 0;
        let loadedBytes = 0;
        const report = () => onProgress?.({loadedFiles, totalFiles: fetched.length, loadedBytes, totalBytes});
        report();
        await Promise.all(fetched.map(async entry => {
            const expected = transferBytesOf(entry);
            let counted = 0;
            await this.preloadOne(entry, count => {
                const added = Math.min(count, expected - counted);
                if (added <= 0) return;
                counted += added;
                loadedBytes += added;
                report();
            });
            loadedFiles++;
            loadedBytes += expected - counted;
            report();
        }));
    }

    public async preloadListed(entries: readonly ListedPreloadEntry[], firstPaths: readonly string[], onProgress?: (progress: PreloadProgress) => void, packs: readonly PreloadPack[] = NO_PACKS): Promise<void> {
        let statOnlyFiles = 0;
        for (const entry of entries) {
            if (entry.statOnly === true) {
                this.recordStatOnly(entry);
                statOnlyFiles++;
            } else {
                this.registerLazy(entry);
            }
        }
        for (const pack of packs) this.registerPack(pack);
        const needed = [...entries.filter(entry => entry.statOnly !== true && entry.lazy !== true), ...packs.filter(pack => pack.lazy !== true).flatMap(pack => pack.files)].map(entry => normalizePath(entry.path));
        const upFront = this.onePathPerLoad([...new Set(needed)].filter(path => this.isPending(path)));
        const first = new Set(firstPaths.map(normalizePath));
        const groups = [upFront.filter(path => first.has(path)), upFront.filter(path => !first.has(path))];
        const totalFiles = statOnlyFiles + upFront.length;
        const totalBytes = upFront.reduce((sum, path) => sum + this.pendingBytesOf(path), 0);
        let doneFiles = statOnlyFiles;
        let doneBytes = 0;
        onProgress?.({loadedFiles: doneFiles, totalFiles, loadedBytes: doneBytes, totalBytes});
        for (const group of groups) {
            const groupBytes = group.reduce((sum, path) => sum + this.pendingBytesOf(path), 0);
            await this.ensureLoaded(group, progress => onProgress?.({
                loadedFiles: doneFiles + progress.loadedFiles,
                totalFiles,
                loadedBytes: doneBytes + progress.loadedBytes,
                totalBytes,
            }));
            doneFiles += group.length;
            doneBytes += groupBytes;
        }
        onProgress?.({loadedFiles: totalFiles, totalFiles, loadedBytes: totalBytes, totalBytes});
    }

    public async refetch(paths: readonly string[], versions: FileVersions = NO_FILE_VERSIONS): Promise<void> {
        this.addVersions(versions);
        const unique = [...new Set(paths.map(normalizePath))];
        await Promise.all(unique.map(path => this.preloadOne({path}, ignoreBytes, REVALIDATED)));
    }

    public isPending(path: string): boolean {
        return this.entries.get(normalizePath(path))?.pending !== undefined;
    }

    public async ensureLoaded(paths: readonly string[], onProgress?: (progress: PreloadProgress) => void): Promise<void> {
        const pending = this.onePathPerLoad([...new Set(paths.map(normalizePath))].filter(path => this.isPending(path)));
        if (pending.length === 0) return;
        const loads = pending.map(path => this.lazyLoadOf(path));
        const totalBytes = loads.reduce((sum, load) => sum + load.totalBytes, 0);
        let loadedFiles = 0;
        const report = () => onProgress?.({
            loadedFiles,
            totalFiles: loads.length,
            loadedBytes: loads.reduce((sum, load) => sum + load.loadedBytes, 0),
            totalBytes,
        });
        for (const load of loads) load.listeners.add(report);
        report();
        try {
            await Promise.all(loads.map(async load => {
                await load.done;
                loadedFiles++;
                report();
            }));
        } finally {
            for (const load of loads) load.listeners.delete(report);
        }
    }

    public loadFetchingAsNeeded<T>(load: () => T, onProgress?: (progress: PreloadProgress) => void): Promise<T> {
        return loadFetchingAsNeeded({
            recordMissedReads: missesOrNone => this.missRecorder = missesOrNone,
            isMissing: path => this.isPending(path),
            sizeOf: path => this.pendingBytesOf(path),
            ensureLoaded: (paths, onFileProgress) => this.ensureLoaded(paths, onFileProgress),
        }, load, onProgress);
    }

    public paths(): string[] {
        return [...this.entries.keys()];
    }

    public readBytes(path: string): Uint8Array {
        return this.bytesOf(path);
    }

    public readText(path: string): string {
        return new TextDecoder("utf-8", {ignoreBOM: true}).decode(this.bytesOf(path));
    }

    public exists(path: string): boolean {
        return this.entries.has(normalizePath(path));
    }

    public stat(path: string): FileStat {
        const entry = this.entry(path);
        if (entry.mtimeMs === undefined) {
            throw new Error(`${path} was preloaded without a modification time; list it with mtimeMs to stat it`);
        }
        return {size: entry.size, mtimeMs: entry.mtimeMs};
    }

    private addVersions(versions: FileVersions): void {
        for (const [path, version] of Object.entries(versions)) this.versions.set(normalizePath(path), version);
    }

    private isListed(path: string): boolean {
        return this.versions.has(normalizePath(path));
    }

    private absent(path: string): undefined {
        if (this.isListed(path)) throw new Error(OUTDATED_PAGE_TEXT);
        return undefined;
    }

    private versionedUrlFor(path: string): string {
        return versionedUrl(this.urlFor(path), this.versions.get(normalizePath(path)));
    }

    private registerLazy(entry: PreloadEntry): void {
        if (entry.size === undefined) throw new Error(`${entry.path} is listed lazy, which needs its size`);
        const path = normalizePath(entry.path);
        if (this.entries.get(path)?.bytes !== undefined) return;
        this.entries.set(path, {bytes: undefined, size: entry.size, mtimeMs: entry.mtimeMs, pending: entry});
    }

    private pendingBytesOf(path: string): number {
        const pending = this.entries.get(path)?.pending;
        return pending === undefined ? 0 : transferBytesOf(this.packOf.get(path) ?? pending);
    }

    private registerPack(pack: PreloadPack): void {
        for (const {path: listed, size} of pack.files) {
            const path = normalizePath(listed), known = this.entries.get(path);
            if (known?.bytes !== undefined) continue;
            this.packOf.set(path, pack);
            if (known === undefined) this.registerLazy({path, size});
        }
    }

    private onePathPerLoad(paths: readonly string[]): string[] {
        const seen = new Set<PreloadPack>();
        return paths.filter(path => {
            const pack = this.packOf.get(path);
            if (pack === undefined) return true;
            if (seen.has(pack)) return false;
            seen.add(pack);
            return true;
        });
    }

    private recordStatOnly(entry: PreloadEntry): void {
        if (entry.size === undefined || entry.mtimeMs === undefined) {
            throw new Error(`${entry.path} is listed stat-only, which needs both its size and mtimeMs`);
        }
        this.entries.set(normalizePath(entry.path), {bytes: undefined, size: entry.size, mtimeMs: entry.mtimeMs});
    }

    private lazyLoadOf(path: string): LazyLoad {
        const pack = this.packOf.get(path), key = pack?.path ?? path, running = this.lazyLoads.get(key);
        if (running !== undefined) return running;
        const entry = pack ?? this.entries.get(path)!.pending!;
        const load: LazyLoad = {done: Promise.resolve(), totalBytes: transferBytesOf(entry), loadedBytes: 0, listeners: new Set()};
        this.lazyLoads.set(key, load);
        load.done = this.fetchLazy(key, load, onBytes => pack === undefined ? this.preloadOne(entry, onBytes) : this.unpack(pack, onBytes));
        return load;
    }

    private async fetchLazy(key: string, load: LazyLoad, fetchNow: (onBytes: (count: number) => void) => Promise<void>): Promise<void> {
        try {
            await fetchNow(count => {
                load.loadedBytes = Math.min(load.totalBytes, load.loadedBytes + count);
                for (const listener of [...load.listeners]) listener();
            });
            load.loadedBytes = load.totalBytes;
        } finally {
            this.lazyLoads.delete(key);
        }
    }

    private async unpack(pack: PreloadPack, onBytes: (count: number) => void): Promise<void> {
        const packed = await this.fetchOrUndefined(pack, onBytes);
        for (const {path: listed, size, offset} of pack.files) {
            const path = normalizePath(listed), entry = this.entries.get(path);
            this.packOf.delete(path);
            if (entry?.pending === undefined) continue;
            if (packed === undefined) this.entries.delete(path);
            else this.entries.set(path, {bytes: packed.slice(offset, offset + size), size, mtimeMs: entry.mtimeMs});
        }
    }

    private async preloadOne(entry: PreloadEntry, onBytes: (count: number) => void, fetchOptions?: FetchFileOptions): Promise<void> {
        const path = normalizePath(entry.path);
        if (entry.statOnly === true) {
            this.recordStatOnly(entry);
            return;
        }
        const bytes = await this.fetchOrUndefined(entry, onBytes, fetchOptions);
        if (bytes === undefined) this.entries.delete(path);
        else this.entries.set(path, {bytes, size: bytes.length, mtimeMs: entry.mtimeMs});
    }

    private fetchOrUndefined(entry: PreloadEntry, onBytes: (count: number) => void, fetchOptions?: FetchFileOptions): Promise<Uint8Array | undefined> {
        return entry.gzipParts === undefined ? this.fetchPlainOrUndefined(entry, onBytes, fetchOptions) : this.fetchGzipPartsOrUndefined(entry, entry.gzipParts, onBytes);
    }

    private async fetchPlainOrUndefined(entry: PreloadEntry, onBytes: (count: number) => void, fetchOptions?: FetchFileOptions): Promise<Uint8Array | undefined> {
        if (this.listsEveryFile && !this.isListed(entry.path)) return undefined;
        const url = this.versionedUrlFor(entry.path);
        const response = await this.fetchFile(url, fetchOptions);
        if (response.status === HTTP_NOT_FOUND) return this.absent(entry.path);
        if (!response.ok) throw httpFailure(entry.path, url, response.status);
        if (response.body === undefined || response.body === null) {
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (entry.size !== undefined && bytes.length !== entry.size) throw sizeMismatch(entry.path, bytes.length, entry.size);
            return bytes;
        }
        return await readStream(response.body, entry.size, entry.path, onBytes);
    }

    private async fetchGzipPartsOrUndefined(entry: PreloadEntry, parts: readonly number[], onBytes: (count: number) => void): Promise<Uint8Array | undefined> {
        const gunzip = createGunzip(entry.path);
        const writer = gunzip.writable.getWriter();
        const output = readStream(gunzip.readable, entry.size, entry.path);
        output.catch(() => undefined);
        try {
            for (let part = 0; part < parts.length; part++) {
                const partPath = `${entry.path}.gz.part${part}`, partUrl = this.versionedUrlFor(partPath);
                const response = await this.fetchFile(partUrl);
                if (part === 0 && response.status === HTTP_NOT_FOUND) {
                    await writer.abort().catch(() => undefined);
                    return this.absent(partPath);
                }
                if (!response.ok) throw httpFailure(`${entry.path} (part ${part})`, partUrl, response.status);
                let received = 0;
                await forEachChunk(response, async chunk => {
                    received += chunk.length;
                    await writer.write(chunk);
                    onBytes(chunk.length);
                });
                if (received !== parts[part]) throw sizeMismatch(`${entry.path} (part ${part})`, received, parts[part]);
            }
            await writer.close();
            return await output;
        } catch (error) {
            await writer.abort(error).catch(() => undefined);
            throw error;
        }
    }

    private bytesOf(path: string): Uint8Array {
        const entry = this.entry(path);
        if (entry.pending !== undefined) {
            this.missRecorder?.push(normalizePath(path));
            throw new Error(`${path} is lazy and not loaded yet; await ensureLoaded first`);
        }
        if (entry.bytes === undefined) throw new Error(`${path} was preloaded stat-only; its contents were not fetched`);
        return entry.bytes;
    }

    private entry(path: string): PreloadedFile {
        const entry = this.entries.get(normalizePath(path));
        if (entry === undefined) throw notPreloaded(path);
        return entry;
    }
}

function ignoreBytes(): void {
}

function transferBytesOf(entry: PreloadEntry): number {
    if (entry.statOnly === true) return 0;
    if (entry.gzipParts !== undefined) return entry.gzipParts.reduce((sum, part) => sum + part, 0);
    return entry.size ?? 0;
}

function httpFailure(what: string, url: string, status: number): Error {
    if (status === OUTDATED_FILE_STATUS) return new Error(OUTDATED_PAGE_TEXT);
    return new Error(`Could not preload ${what} from ${url}: HTTP ${status}`);
}

function notPreloaded(path: string): Error {
    const error = new Error(`ENOENT: no such file or directory, not preloaded: ${path}`) as Error & {code: string};
    error.code = "ENOENT";
    return error;
}
