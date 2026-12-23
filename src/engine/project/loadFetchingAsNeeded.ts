import type {ProjectLoadProgressListener} from "./assetFiles";

export interface FetchableFiles {
    recordMissedReads(missesOrNone: string[] | undefined): void;

    isMissing(path: string): boolean;

    sizeOf(path: string): number;

    ensureLoaded(paths: readonly string[], onProgress: ProjectLoadProgressListener): Promise<void>;
}

export async function loadFetchingAsNeeded<T>(files: FetchableFiles, load: () => T, onProgress?: ProjectLoadProgressListener, maxFetches = Number.POSITIVE_INFINITY): Promise<T> {
    const fetched = new Set<string>();
    let finishedBytes = 0;
    while (fetched.size <= maxFetches) {
        const misses: string[] = [];
        files.recordMissedReads(misses);
        let result: T | undefined;
        let failure: unknown;
        let failed = false;
        try {
            result = load();
        } catch (error) {
            failure = error;
            failed = true;
        } finally {
            files.recordMissedReads(undefined);
        }
        const next = misses.find(path => files.isMissing(path));
        if (next === undefined) {
            if (failed) throw failure;
            return result as T;
        }
        if (fetched.has(next)) throw failed ? failure : new Error(`${next} was fetched but its loader still could not read it`);
        fetched.add(next);
        const before = finishedBytes, size = files.sizeOf(next);
        await files.ensureLoaded([next], progress => onProgress?.({
            loadedFiles: fetched.size - 1 + progress.loadedFiles,
            totalFiles: fetched.size,
            loadedBytes: before + progress.loadedBytes,
            totalBytes: before + progress.totalBytes,
        }));
        finishedBytes += size;
    }
    throw new Error(`Loading kept asking for more project files after ${maxFetches} fetches`);
}
