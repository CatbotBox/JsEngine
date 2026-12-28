import {describe, expect, test} from "../../engine/testing/harness";
import {failureOf, nextTask} from "../../engine/testing/promises";
import {OUTDATED_FILE_STATUS, OUTDATED_PAGE_TEXT} from "./fileVersions";
import type {PreloadProgress} from "./preloadedFileSource";
import {WebProjectAssetFiles} from "./webProjectAssets";
import {projectAssetManifestPath} from "./projectAssetManifest";
import type {ProjectAssetManifest} from "./projectAssetManifest";
import {projectFilePreload} from "./projectFilePreload";
import {FakeSite} from "./testing/servedFiles";

const DIRECTORY = "games/demo";
const MANIFEST_PATH = projectAssetManifestPath(DIRECTORY);
const UP_FRONT_TEXT = "up front";
const LAZY_TEXT = "fetched later";
const SECOND_LAZY_TEXT = "fetched after that";
const SPLASH_TEXT = "logo";
const MTIME_MS = 1;

function sitePath(path: string): string {
    return `${DIRECTORY}/${path}`;
}

const MANIFEST: ProjectAssetManifest = {
    prefabs: [],
    files: [
        {path: sitePath("model.cache"), size: UP_FRONT_TEXT.length, mtimeMs: MTIME_MS},
        {path: sitePath("model.source"), size: 1000, mtimeMs: MTIME_MS, statOnly: true},
        {path: sitePath("big.cache"), size: LAZY_TEXT.length, mtimeMs: MTIME_MS, lazy: true},
        {path: sitePath("big.texture"), size: SECOND_LAZY_TEXT.length, mtimeMs: MTIME_MS, lazy: true},
    ],
};

function servedSite(manifest: ProjectAssetManifest = MANIFEST): FakeSite {
    return new FakeSite({
        [MANIFEST_PATH]: JSON.stringify(manifest),
        [sitePath("model.cache")]: UP_FRONT_TEXT,
        [sitePath("big.cache")]: LAZY_TEXT,
        [sitePath("big.texture")]: SECOND_LAZY_TEXT,
        [sitePath("logo.png")]: SPLASH_TEXT,
    });
}

describe("PreloadedFileSource.loadFetchingAsNeeded", () => {
    test("fetches the first lazy file each pass reads until the load succeeds", async () => {
        const site = new FakeSite({"a.txt": "A", "b.txt": "B"}), files = site.fileSource(), progress: PreloadProgress[] = [];
        await files.preload([{path: "a.txt", size: 1, lazy: true}, {path: "b.txt", size: 1, lazy: true}]);
        expect(await files.loadFetchingAsNeeded(() => files.readText("a.txt") + files.readText("b.txt"), each => progress.push(each))).toBe("AB");
        expect([site.requested, progress.at(-1)]).toEqual([["a.txt", "b.txt"], {loadedFiles: 2, totalFiles: 2, loadedBytes: 2, totalBytes: 2}]);
    });

    test("a failure that no pending file explains is rethrown without fetching", async () => {
        const site = new FakeSite(), files = site.fileSource();
        expect(await failureOf(files.loadFetchingAsNeeded(() => files.readText("missing.txt")))).toBe("ENOENT: no such file or directory, not preloaded: missing.txt");
        expect(site.requested).toEqual([]);
    });
});

describe("WebProjectAssetFiles", () => {
    test("fetches the files listed up front, registers the others, and lists the fetchable ones by project path", async () => {
        const site = servedSite(), files = site.fileSource(), assets = await WebProjectAssetFiles.open(files, DIRECTORY);
        expect(site.requested).toEqual([MANIFEST_PATH, sitePath("model.cache")]);
        expect([files.isPending(sitePath("big.cache")), files.stat(sitePath("model.source"))]).toEqual([true, {size: 1000, mtimeMs: MTIME_MS}]);
        expect(assets.list().map(file => file.path)).toEqual(["model.cache", "big.cache", "big.texture"]);
    });

    test("reports every fetch, stat-only listings included, as one growing status line until reporting stops, and waits for fetches in flight", async () => {
        const statuses: string[] = [], files = servedSite().fileSource(), assets = await WebProjectAssetFiles.open(files, DIRECTORY, text => statuses.push(text));
        const load = assets.loadFetchingAsNeeded(() => files.readText(sitePath("big.cache")));
        await assets.whenIdle();
        expect([files.isPending(sitePath("big.cache")), await load, statuses.at(-1)]).toEqual([false, LAZY_TEXT, "Loading assets: 3/3 files, 0.0/0.0 MB"]);
        assets.stopReporting();
        const shown = statuses.length;
        await assets.ensureLoaded(["big.texture"]);
        expect([files.readText(sitePath("big.texture")), statuses.length]).toEqual([SECOND_LAZY_TEXT, shown]);
    });

    test("opening while preloading resolves once the list is fetched, fetches the splash files first, and serves an up-front file read before the preload ends", async () => {
        const logo = sitePath("logo.png"), model = sitePath("model.cache");
        const site = servedSite({...MANIFEST, files: [...MANIFEST.files, {path: logo, size: SPLASH_TEXT.length, mtimeMs: MTIME_MS}], splashFiles: [logo]});
        const files = site.fileSource(), releaseLogo = site.hold(logo);
        const {assets, preloaded} = await WebProjectAssetFiles.openPreloading(files, DIRECTORY);
        let preloadDone = false;
        void preloaded.then(() => preloadDone = true);
        await nextTask();
        expect(site.requested).toEqual([MANIFEST_PATH, logo]);
        expect([await assets.loadFetchingAsNeeded(() => files.readText(model)), preloadDone]).toEqual([UP_FRONT_TEXT, false]);
        releaseLogo();
        await preloaded;
        expect([site.requested, files.readText(logo)]).toEqual([[MANIFEST_PATH, logo, model], SPLASH_TEXT]);
    });

    test("a project without asset files shows no status", async () => {
        const statuses: string[] = [];
        await WebProjectAssetFiles.open(servedSite({prefabs: [], files: []}).fileSource(), DIRECTORY, text => statuses.push(text));
        expect(statuses).toEqual([]);
    });

    test("asks the server again for the list, by its version when the page knows it, and for the rest by the versions in the list", async () => {
        const model = sitePath("model.cache"), big = sitePath("big.cache"), listUrl = `${MANIFEST_PATH}?v=l1`, unlisted = sitePath("menu.scene.json");
        const site = new FakeSite({
            [listUrl]: JSON.stringify({...MANIFEST, versions: {[model]: "m1", [big]: "b1", [unlisted]: "s1"}}),
            [`${model}?v=m1`]: UP_FRONT_TEXT,
            [`${big}?v=b1`]: LAZY_TEXT,
            [`${unlisted}?v=s1`]: "{}",
        });
        const files = site.fileSource(), {assets, preloaded} = await WebProjectAssetFiles.openPreloading(files, DIRECTORY, undefined, "l1");
        await preloaded;
        await assets.ensureLoaded(["big.cache"]);
        await projectFilePreload(files, DIRECTORY)(["menu.scene.json"]);
        expect([site.requested, site.caches]).toEqual([[listUrl, `${model}?v=m1`, `${big}?v=b1`, `${unlisted}?v=s1`], ["no-cache", undefined, undefined, undefined]]);
    });

    test("without versions it asks the server again for the list too, and for every file by its plain address", async () => {
        const site = servedSite();
        await WebProjectAssetFiles.open(site.fileSource(), DIRECTORY);
        expect([site.requested, site.caches]).toEqual([[MANIFEST_PATH, sitePath("model.cache")], ["no-cache", undefined]]);
    });

    test("an old page's list is refused before any other file is asked for", async () => {
        const site = servedSite(), listUrl = `${MANIFEST_PATH}?v=old`;
        site.failures.set(listUrl, OUTDATED_FILE_STATUS);
        expect(await failureOf(WebProjectAssetFiles.openPreloading(site.fileSource(), DIRECTORY, undefined, "old"))).toBe(OUTDATED_PAGE_TEXT);
        expect(site.requested).toEqual([listUrl]);
    });

    test("a site built without the asset list fails, naming the file and the build command", async () => {
        expect(await failureOf(WebProjectAssetFiles.open(new FakeSite().fileSource(), DIRECTORY)))
            .toBe(`${MANIFEST_PATH} was not found: build the site with jsengine build --target web, which lists the project's asset files there`);
    });
});
