import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {loadFetchingAsNeeded} from "../project/loadFetchingAsNeeded";
import {assetReferencePreloads} from "../scene/assetPreload";
import type {FileSource} from "../platform/platform";
import {TEXT_FILE_ASSET_TYPE_NAME, TextFile} from "./textFile";

const PAGE_PATH = "pages/start.md";
const PAGE_TEXT = "# Start\n";
const NOT_FETCHED = "is lazy and not loaded yet";

class LazyFiles implements FileSource {
    private readonly fetched = new Set<string>();
    private misses: string[] | undefined;

    public constructor(private readonly files: FileSource) {
    }

    public exists(path: string): boolean {
        return this.files.exists(path);
    }

    public readBytes(path: string): Uint8Array {
        this.requireFetched(path);
        return this.files.readBytes(path);
    }

    public readText(path: string): string {
        this.requireFetched(path);
        return this.files.readText(path);
    }

    public recordMissedReads(missesOrNone: string[] | undefined): void {
        this.misses = missesOrNone;
    }

    public isMissing(path: string): boolean {
        return !this.fetched.has(path);
    }

    public sizeOf(path: string): number {
        return this.files.readBytes(path).length;
    }

    public async ensureLoaded(paths: readonly string[]): Promise<void> {
        for (const path of paths) this.fetched.add(path);
    }

    private requireFetched(path: string): void {
        if (this.fetched.has(path)) return;
        this.misses?.push(path);
        throw new Error(`${path} ${NOT_FETCHED}`);
    }
}

function pageFiles(): LazyFiles {
    return new LazyFiles(new MemoryPlatform({files: {[PAGE_PATH]: PAGE_TEXT}}).files);
}

describe("text files", () => {
    test("a text file is not preloaded unless its reference asks for it", () => {
        const files = pageFiles(), reference = {kind: TEXT_FILE_ASSET_TYPE_NAME, path: PAGE_PATH};
        expect(assetReferencePreloads(reference, engineRegistry(), files)).toBe(false);
        expect(assetReferencePreloads({...reference, preload: true}, engineRegistry(), files)).toBe(true);
    });

    test("reading the text before the file is fetched names the file and the call that fetches it", async () => {
        const files = pageFiles(), page = TextFile.fromFile(PAGE_PATH, files);
        expect(() => page.text).toThrow(`"${PAGE_PATH}" could not be read: ${PAGE_PATH} ${NOT_FETCHED}`);
        expect(() => page.text).toThrow(`ensureLoaded(["${PAGE_PATH}"])`);
        await files.ensureLoaded([PAGE_PATH]);
        expect(page.text).toBe(PAGE_TEXT);
    });

    test("loadFetchingAsNeeded fetches the texts a load reads", async () => {
        const files = pageFiles(), page = TextFile.fromFile(PAGE_PATH, files);
        expect(await loadFetchingAsNeeded(files, () => page.text)).toBe(PAGE_TEXT);
    });

    test("a missing file fails where it is named", () => {
        expect(() => TextFile.fromFile("pages/gone.md", pageFiles())).toThrow(`Text file "pages/gone.md" was not found`);
    });
});
