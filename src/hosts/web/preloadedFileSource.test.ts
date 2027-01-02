import {gzipSync} from "zlib";
import {describe, expect, test} from "../../engine/testing/harness";
import {OUTDATED_FILE_STATUS, OUTDATED_PAGE_TEXT} from "./fileVersions";
import {PreloadedFileSource} from "./preloadedFileSource";
import type {PreloadProgress} from "./preloadedFileSource";
import {MemoryFileSource} from "../../engine/testing/memoryPlatform";
import {failureOf, nextTask} from "../../engine/testing/promises";
import {Mesh} from "../../engine/rendering/3d/mesh";
import {meshCachePathFor, readMeshCache} from "../../engine/assets/meshCache";
import {inflate} from "../../engine/assets/image/inflate";
import {FakeSite} from "./testing/servedFiles";
import type {ServedFiles} from "./testing/servedFiles";

const NO_ERROR = "(no error)";
const BYTES = Uint8Array.from({length: 50_000}, (_, i) => (i * 7 + (i >> 3)) % 251);

function gzipParts(path: string, bytes: Uint8Array, cuts: readonly number[]): {served: ServedFiles, parts: number[]} {
    const compressed = new Uint8Array(gzipSync(bytes, {level: 9})), bounds = [0, ...cuts, compressed.length];
    const parts = bounds.slice(1).map((end, part) => compressed.slice(bounds[part], end));
    return {served: Object.fromEntries(parts.map((part, index) => [`${path}.gz.part${index}`, part])), parts: parts.map(part => part.length)};
}

describe("PreloadedFileSource", () => {
    test("preloaded files read synchronously, keyed by normalized path, from the encoded path under the base URL", async () => {
        const site = new FakeSite({"/assets/models/my%20a.txt": "hello", "/assets/models/b.bin": new Uint8Array([1, 2, 3])});
        const files = new PreloadedFileSource({baseUrl: "/assets/", fetch: site.fetch});
        await files.preload(["./models/my a.txt", "models\\b.bin"]);
        expect(files.readText("./models//my a.txt")).toBe("hello");
        expect([...files.readBytes("models/b.bin")]).toEqual([1, 2, 3]);
        expect(files.exists("models/sub/../b.bin")).toBe(true);
        expect(files.paths().sort()).toEqual(["models/b.bin", "models/my a.txt"]);
    });

    test("a 404 is a missing file: exists is false and reads throw ENOENT", async () => {
        const files = new FakeSite().fileSource();
        await files.preload(["gone.obj"]);
        expect(files.exists("gone.obj")).toBe(false);
        let code: unknown;
        try {
            files.readBytes("gone.obj");
        } catch (error) {
            code = (error as {code?: unknown}).code;
        }
        expect(code).toBe("ENOENT");
    });

    test("it is read-only, and stat needs a manifest modification time", async () => {
        const files = new FakeSite({"a.obj": "abc", "b.obj": "abcd"}).fileSource();
        await files.preload(["a.obj", {path: "b.obj", mtimeMs: 1234}]);
        expect((files as {write?: unknown}).write).toBeUndefined();
        expect(() => files.stat("a.obj")).toThrow("modification time");
        expect(files.stat("b.obj")).toEqual({size: 4, mtimeMs: 1234});
    });

    test("a stat-only entry is not fetched: it exists and stats from the manifest, reads throw", async () => {
        const site = new FakeSite({"big.obj": "never fetched"}), files = site.fileSource();
        await files.preload([{path: "big.obj", size: 86_000_000, mtimeMs: 42.5, statOnly: true}]);
        expect([site.requested, files.exists("big.obj"), files.stat("./big.obj")]).toEqual([[], true, {size: 86_000_000, mtimeMs: 42.5}]);
        expect(() => files.readBytes("big.obj")).toThrow("stat-only");
        expect(await failureOf(files.preload([{path: "x.obj", statOnly: true, size: 1}]))).toBe("x.obj is listed stat-only, which needs both its size and mtimeMs");
    });

    test("a listed size must match the bytes fetched, whole or streamed", async () => {
        for (const chunkBytes of [undefined, 2]) {
            const files = new FakeSite({"a.mtl": "abc"}, chunkBytes).fileSource();
            expect(await failureOf(files.preload([{path: "a.mtl", size: 3}]))).toBe(NO_ERROR);
            for (const size of [2, 4]) expect((await failureOf(files.preload([{path: "a.mtl", size}]))).includes("rebuild")).toBe(true);
        }
    });

    test("progress reports the start and every entry but lazy ones once, with the listed bytes", async () => {
        const reports: string[] = [];
        await new FakeSite({"a": "abc", "b": "abcdefg"}).fileSource().preload([
            {path: "a", size: 3}, {path: "b", size: 7}, {path: "c.obj", size: 1000, mtimeMs: 1, statOnly: true}, {path: "huge", size: 90_000_000, lazy: true},
        ], progress => reports.push(`${progress.loadedFiles}/${progress.totalFiles} ${progress.loadedBytes}/${progress.totalBytes}`));
        expect([reports.length, reports[0], reports.at(-1)]).toEqual([4, "0/3 0/10", "3/3 10/10"]);
    });

    test("streamed bodies report bytes as they arrive; an entry without a size counts none", async () => {
        const files = new FakeSite({"big.bin": BYTES, "free.bin": BYTES}, 5000).fileSource(), loaded: number[] = [];
        await files.preload([{path: "big.bin", size: BYTES.length}, "free.bin"], progress => loaded.push(progress.loadedBytes));
        expect([files.readBytes("big.bin"), files.readBytes("free.bin")]).toEqual([BYTES, BYTES]);
        expect(loaded.length).toBeGreaterThan(10);
        expect([...loaded].sort((a, b) => a - b)).toEqual(loaded);
        expect(loaded.at(-1)).toBe(BYTES.length);
    });
});

describe("PreloadedFileSource refetch", () => {
    test("refetch replaces the bytes of each path once, asking the server to revalidate its cache", async () => {
        const site = new FakeSite({"tuning.json": "old"}), files = site.fileSource();
        await files.preload(["tuning.json"]);
        site.served["tuning.json"] = "new and longer";
        await files.refetch(["tuning.json", "./tuning.json"]);
        expect([files.readText("tuning.json"), site.caches]).toEqual(["new and longer", [undefined, "no-cache"]]);
    });

    test("a refetched file the server no longer has is gone; an HTTP failure rejects and keeps the old bytes", async () => {
        const site = new FakeSite({"a.json": "a", "b.json": "b"}), files = site.fileSource();
        await files.preload(["a.json", "b.json"]);
        delete site.served["a.json"];
        await files.refetch(["a.json"]);
        expect(files.exists("a.json")).toBe(false);
        site.failures.set("b.json", 500);
        expect(await failureOf(files.refetch(["b.json"]))).toBe("Could not preload b.json from b.json: HTTP 500");
        expect(files.readText("b.json")).toBe("b");
    });
});

describe("PreloadedFileSource lazy entries", () => {
    test("a lazy entry is registered, not fetched: it exists and stats, reads throw until ensureLoaded", async () => {
        const site = new FakeSite({"big.cache": "lots of bytes", "small.mtl": "kd"}), files = site.fileSource();
        await files.preload([{path: "big.cache", size: 13, mtimeMs: 7, lazy: true}, "small.mtl"]);
        expect([site.requested, files.exists("big.cache"), files.isPending("./big.cache"), files.isPending("small.mtl")]).toEqual([["small.mtl"], true, true, false]);
        expect(files.stat("big.cache")).toEqual({size: 13, mtimeMs: 7});
        expect(() => files.readBytes("big.cache")).toThrow("ensureLoaded");
        await files.ensureLoaded(["big.cache"]);
        expect([files.isPending("big.cache"), files.readText("big.cache"), files.stat("big.cache")]).toEqual([false, "lots of bytes", {size: 13, mtimeMs: 7}]);
    });

    test("ensureLoaded fetches only pending paths: loaded, stat-only, unknown and repeated paths fetch nothing", async () => {
        const site = new FakeSite({"a": "a", "lazy": "zz"}), files = site.fileSource(), reports: PreloadProgress[] = [];
        await files.preload(["a", {path: "lazy", size: 2, lazy: true}, {path: "s.obj", size: 9, mtimeMs: 1, statOnly: true}]);
        await files.ensureLoaded(["a", "s.obj", "never-listed", "lazy", "./lazy"], progress => reports.push(progress));
        expect([site.requested, reports.splice(0).at(-1)]).toEqual([["a", "lazy"], {loadedFiles: 1, totalFiles: 1, loadedBytes: 2, totalBytes: 2}]);
        await files.ensureLoaded(["lazy"], progress => reports.push(progress));
        expect([site.requested, reports]).toEqual([["a", "lazy"], []]);
    });

    test("concurrent ensureLoaded calls share one fetch, and both see its progress", async () => {
        const site = new FakeSite({"m.bin": BYTES}, 5000), files = site.fileSource(), loaded: number[][] = [[], []];
        await files.preload([{path: "m.bin", size: BYTES.length, lazy: true}]);
        await Promise.all(loaded.map(seen => files.ensureLoaded(["m.bin"], progress => seen.push(progress.loadedBytes))));
        expect([site.requested, files.readBytes("m.bin")]).toEqual([["m.bin"], BYTES]);
        for (const seen of loaded) expect([seen.length > 5, seen.at(-1)]).toEqual([true, BYTES.length]);
    });

    test("a failed lazy fetch rejects and stays pending, so the next call fetches it again", async () => {
        const site = new FakeSite({"flaky.bin": "second time"}), files = site.fileSource();
        site.failures.set("flaky.bin", 503);
        await files.preload([{path: "flaky.bin", size: 11, lazy: true}]);
        expect((await failureOf(files.ensureLoaded(["flaky.bin"]))).includes("HTTP 503")).toBe(true);
        expect(files.isPending("flaky.bin")).toBe(true);
        site.failures.clear();
        await files.ensureLoaded(["flaky.bin"]);
        expect(files.readText("flaky.bin")).toBe("second time");
    });

    test("a lazy entry needs a size; one the server does not have becomes absent", async () => {
        const files = new FakeSite().fileSource();
        expect(await failureOf(files.preload([{path: "x.bin", lazy: true}]))).toBe("x.bin is listed lazy, which needs its size");
        await files.preload([{path: "gone.bin", size: 5, lazy: true}]);
        await files.ensureLoaded(["gone.bin"]);
        expect([files.exists("gone.bin"), files.isPending("gone.bin")]).toEqual([false, false]);
    });

    test("preloadListed lists every file at once, fetches the first paths before the rest, and a file read meanwhile is fetched on demand once", async () => {
        const site = new FakeSite({"art/logo.png": "LOGO", "level.bin": "LEVEL", "far.bin": "FAR"}), files = site.fileSource(), reports: PreloadProgress[] = [];
        const releaseLogo = site.hold("art/logo.png"), releaseLevel = site.hold("level.bin");
        const preloading = files.preloadListed([
            {path: "far.bin", size: 3, lazy: true}, {path: "level.bin", size: 5}, {path: "art/logo.png", size: 4}, {path: "model.obj", size: 9, mtimeMs: 1, statOnly: true},
        ], ["./art/logo.png"], progress => reports.push(progress));
        expect([...["level.bin", "art/logo.png", "far.bin"].map(path => files.isPending(path)), files.stat("model.obj")]).toEqual([true, true, true, {size: 9, mtimeMs: 1}]);
        await nextTask();
        expect(site.requested).toEqual(["art/logo.png"]);
        const onDemand = files.ensureLoaded(["level.bin"]);
        releaseLogo();
        await nextTask();
        expect(files.readText("art/logo.png")).toBe("LOGO");
        releaseLevel();
        await Promise.all([preloading, onDemand]);
        expect([site.requested, files.readText("level.bin"), files.isPending("far.bin")]).toEqual([["art/logo.png", "level.bin"], "LEVEL", true]);
        expect([reports[0], reports.at(-1)]).toEqual([{loadedFiles: 1, totalFiles: 3, loadedBytes: 0, totalBytes: 9}, {loadedFiles: 3, totalFiles: 3, loadedBytes: 9, totalBytes: 9}]);
    });

    test("a lazy, gzip-compressed mesh cache of a stat-only obj loads through ensureLoaded and then Mesh.fromFile", async () => {
        const source = new MemoryFileSource({"m/tri.obj": "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"}), cachePath = meshCachePathFor("m/tri.obj");
        Mesh.fromFile("m/tri.obj", {files: source, inflate});
        const cache = source.readBytes(cachePath), {served, parts} = gzipParts(cachePath, cache, [5]), files = new FakeSite(served, 64).fileSource();
        await files.preload([{path: "m/tri.obj", ...source.stat("m/tri.obj"), statOnly: true}, {path: cachePath, size: cache.length, mtimeMs: 1, lazy: true, gzipParts: parts}]);
        expect(readMeshCache("m/tri.obj", files)).toBeUndefined();
        await files.ensureLoaded(["m/tri.obj", cachePath]);
        expect(Mesh.fromFile("m/tri.obj", {files, inflate}).triangleCount).toBe(1);
    });
});

describe("PreloadedFileSource gzip parts", () => {
    test("parts are fetched from <url>.gz.partN in order and decompressed, streamed or not", async () => {
        const {served, parts} = gzipParts("dir/my%20file.bin", BYTES, [10, 400]);
        for (const chunkBytes of [97, undefined]) {
            const site = new FakeSite(served, chunkBytes), files = site.fileSource();
            await files.preload([{path: "dir/my file.bin", size: BYTES.length, gzipParts: parts}]);
            expect([site.requested, files.readBytes("dir/my file.bin")]).toEqual([[0, 1, 2].map(part => `dir/my%20file.bin.gz.part${part}`), BYTES]);
        }
    });

    test("progress counts the compressed bytes of every part", async () => {
        const {served, parts} = gzipParts("a.bin", BYTES, [100]), totalBytes = parts[0] + parts[1];
        const files = new FakeSite(served, 50).fileSource(), reports: PreloadProgress[] = [];
        await files.preload([{path: "a.bin", size: BYTES.length, lazy: true, gzipParts: parts}]);
        await files.ensureLoaded(["a.bin"], progress => reports.push(progress));
        expect([reports[0], reports.at(-1)]).toEqual([{loadedFiles: 0, totalFiles: 1, loadedBytes: 0, totalBytes}, {loadedFiles: 1, totalFiles: 1, loadedBytes: totalBytes, totalBytes}]);
        expect(reports.length).toBeGreaterThan(3);
    });

    test("a part of the wrong size, a decompressed size that differs, corrupt data or a missing later part rejects and leaves no file; a missing first part is an absent file", async () => {
        const {served, parts} = gzipParts("a.bin", BYTES, [100]), [first, second] = Object.keys(served), corrupt = (served[second] as Uint8Array).map((byte, i) => i % 3 === 0 ? byte ^ 0x5a : byte);
        const cases: [served: ServedFiles, size: number, gzipParts: number[], messageHas: string[]][] = [
            [served, BYTES.length, [parts[0] + 1, parts[1] - 1], ["part 0", "rebuild"]],
            [served, BYTES.length - 1, parts, ["rebuild"]],
            [served, BYTES.length + 1, parts, ["rebuild"]],
            [{...served, [second]: corrupt}, BYTES.length, parts, []],
            [{[first]: served[first]}, BYTES.length, parts, ["part 1", "HTTP 404"]],
            [{}, BYTES.length, parts, [NO_ERROR]],
        ];
        for (const [site, size, listedParts, messageHas] of cases) {
            const files = new FakeSite(site).fileSource();
            const message = await failureOf(files.preload([{path: "a.bin", size, gzipParts: listedParts}]));
            expect([message === NO_ERROR, messageHas.filter(part => !message.includes(part)), files.exists("a.bin")]).toEqual([messageHas.includes(NO_ERROR), [], false]);
        }
    });
});

describe("PreloadedFileSource packs", () => {
    const PACK = {path: "packs/0.pack", size: 9, files: [{path: "a.png", size: 2, offset: 0}, {path: "b.png", size: 3, offset: 2}, {path: "level.json", size: 4, offset: 5}]};
    const LISTED = [{path: "a.png", size: 2, mtimeMs: 1}, {path: "b.png", size: 3, mtimeMs: 2}, {path: "big.bin", size: 3}];
    const NOTHING_FIRST: readonly string[] = [];

    test("one request brings every file of a pack, also those that only the pack lists", async () => {
        const site = new FakeSite({"packs/0.pack": "AABBB{11}", "big.bin": "BIG"}), files = site.fileSource(), reports: PreloadProgress[] = [];
        await files.preloadListed(LISTED, NOTHING_FIRST, progress => reports.push(progress), [PACK]);
        expect(site.requested).toEqual(["packs/0.pack", "big.bin"]);
        expect(["a.png", "b.png", "level.json", "big.bin"].map(path => files.readText(path))).toEqual(["AA", "BBB", "{11}", "BIG"]);
        expect([files.stat("b.png"), reports[0], reports.at(-1)]).toEqual([{size: 3, mtimeMs: 2}, {loadedFiles: 0, totalFiles: 2, loadedBytes: 0, totalBytes: 12}, {loadedFiles: 2, totalFiles: 2, loadedBytes: 12, totalBytes: 12}]);
    });

    test("a compressed pack is unpacked, and a changed copy of one file leaves the others alone", async () => {
        const {served, parts} = gzipParts(PACK.path, new TextEncoder().encode("AABBB{11}"), []), files = new FakeSite(served).fileSource();
        await files.preloadListed(LISTED.slice(0, 2), NOTHING_FIRST, undefined, [{...PACK, gzipParts: parts}]);
        files.readBytes("a.png").fill(0);
        expect(files.readText("b.png")).toBe("BBB");
    });

    test("a pack that isn't needed yet waits for the first file that is, and is fetched once for all who ask", async () => {
        const site = new FakeSite({"packs/0.pack": "AABBB{11}"}), files = site.fileSource();
        await files.preloadListed(LISTED.slice(0, 2).map(file => ({...file, lazy: true})), NOTHING_FIRST, undefined, [{...PACK, lazy: true}]);
        expect([site.requested, files.isPending("level.json")]).toEqual([[], true]);
        await Promise.all([files.ensureLoaded(["a.png", "b.png"]), files.ensureLoaded(["level.json"])]);
        expect([site.requested, files.readText("level.json")]).toEqual([["packs/0.pack"], "{11}"]);
    });

    test("a pack that failed can be asked for again, and one of an older page says so", async () => {
        const served: ServedFiles = {}, files = new FakeSite(served).fileSource();
        files.useVersions({"packs/0.pack": "a1"});
        const load = (): Promise<void> => files.preloadListed(LISTED.slice(0, 2), NOTHING_FIRST, undefined, [PACK]);
        expect([await failureOf(load()), files.isPending("a.png")]).toEqual([OUTDATED_PAGE_TEXT, true]);
        served["packs/0.pack?v=a1"] = "AABBB{11}";
        await load();
        expect(files.readText("a.png")).toBe("AA");
    });
});

describe("PreloadedFileSource with file versions", () => {
    const text = "one two three four ".repeat(50), {served: partsServed, parts} = gzipParts("big one.txt", new TextEncoder().encode(text), [20]);
    const versions = {"plain file.txt": "a1", "big one.txt.gz.part0": "b0", "big one.txt.gz.part1": "b1", "later.txt": "c1", "data/unlisted.json": "d1"};
    const versionedSite = (): FakeSite => new FakeSite({
        "plain%20file.txt?v=a1": "plain",
        "big%20one.txt.gz.part0?v=b0": partsServed["big one.txt.gz.part0"],
        "big%20one.txt.gz.part1?v=b1": partsServed["big one.txt.gz.part1"],
        "later.txt?v=c1": "later",
        "data/unlisted.json?v=d1": "{}",
        "added.txt": "by a later build",
    });

    test("a file without a version is not there, and is not asked for", async () => {
        const site = versionedSite(), files = site.fileSource();
        files.useVersions(versions);
        await files.preload(["added.txt"]);
        expect([files.exists("added.txt"), site.requested]).toEqual([false, []]);
    });

    test("a file with a version that is gone says that the page is out of date", async () => {
        const site = new FakeSite({}), files = site.fileSource();
        files.useVersions(versions);
        const gone = [files.preload(["plain file.txt"]), files.preload([{path: "big one.txt", size: text.length, gzipParts: parts}])];
        expect(await Promise.all(gone.map(failureOf))).toEqual(gone.map(() => OUTDATED_PAGE_TEXT));
    });

    test("a list that is asked for by its version leaves other files as they were", async () => {
        const site = new FakeSite({"list.json?v=e1": "{}", "added.txt": "found"}), files = site.fileSource();
        await files.refetch(["list.json"], {"list.json": "e1"});
        await files.preload(["added.txt", "missing.txt"]);
        expect([files.readText("list.json"), files.readText("added.txt"), files.exists("missing.txt")]).toEqual(["{}", "found", false]);
    });

    test("asks for plain files, gzip parts, lazy files and files that are in no list by their versions", async () => {
        const site = versionedSite(), files = site.fileSource();
        files.useVersions(versions);
        await files.preload(["plain file.txt", {path: "big one.txt", size: text.length, gzipParts: parts}, {path: "later.txt", size: 5, lazy: true}]);
        await files.ensureLoaded(["./later.txt"]);
        await files.preload(["data/unlisted.json"]);
        expect([...site.requested].sort()).toEqual(Object.keys(site.served).filter(url => url !== "added.txt").sort());
        expect(["plain file.txt", "big one.txt", "later.txt", "data/unlisted.json"].map(path => files.readText(path))).toEqual(["plain", text, "later", "{}"]);
        expect(files.urlFor("plain file.txt")).toBe("plain%20file.txt");
    });

    test("a refused version says that the page is out of date, and never that the file is missing", async () => {
        const site = versionedSite(), files = site.fileSource();
        files.useVersions(versions);
        for (const url of Object.keys(site.served)) site.failures.set(url, OUTDATED_FILE_STATUS);
        await files.preload([{path: "later.txt", size: 5, lazy: true}]);
        const refused = [
            files.preload(["plain file.txt"]),
            files.preload([{path: "big one.txt", size: text.length, gzipParts: parts}]),
            files.ensureLoaded(["later.txt"]),
            files.refetch(["data/unlisted.json"]),
        ];
        expect(await Promise.all(refused.map(failureOf))).toEqual(refused.map(() => OUTDATED_PAGE_TEXT));
    });

    test("a lazy file that was refused stays listed and can be asked for again", async () => {
        const site = versionedSite(), files = site.fileSource();
        files.useVersions(versions);
        await files.preload([{path: "later.txt", size: 5, lazy: true}]);
        site.failures.set("later.txt?v=c1", OUTDATED_FILE_STATUS);
        expect(await failureOf(files.ensureLoaded(["later.txt"]))).toBe(OUTDATED_PAGE_TEXT);
        expect([files.exists("later.txt"), files.isPending("later.txt")]).toEqual([true, true]);
        site.failures.clear();
        await files.ensureLoaded(["later.txt"]);
        expect(files.readText("later.txt")).toBe("later");
    });
});
