import {cpSync, rmSync} from "fs";
import {join, resolve} from "path";
import {sceneText} from "../../src/engine/testing/sceneDocuments";
import {connectWorldWorker} from "../../src/hosts/web";
import type {WorldWorker, WorldWorkerPage} from "../../src/hosts/web";
import {FILE_VERSION_PARAMETER, OUTDATED_FILE_STATUS, OUTDATED_PAGE_TEXT, pageFileVersions, versionedUrl} from "../../src/hosts/web/fileVersions";
import type {FileVersions} from "../../src/hosts/web/fileVersions";
import {PreloadedFileSource} from "../../src/hosts/web/preloadedFileSource";
import {PROJECT_ASSET_MANIFEST_FILE} from "../../src/hosts/web/projectAssetManifest";
import {FakeCellDisplay} from "../../src/hosts/web/testing/fakeWorldWorker";
import {WebProjectAssetFiles} from "../../src/hosts/web/webProjectAssets";
import {PAGE_RESOURCE_REFERENCE} from "../../src/toolchain/build/pageReferences";
import {buildWebSite} from "../../src/toolchain/build/webBuild";
import {writeGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {projectSlug, WEB_PROJECT_DIRECTORY, webBundleFile, webWorkerBundle} from "../../src/toolchain/projectLayout";
import {webDistOf} from "../../src/toolchain/repoPaths";
import {productionSiteResponder, VersionedCaching} from "../../src/toolchain/serve/siteFiles";
import {bookProject, GUIDE_FILE, HOSTED_NOTE_FILE, HOSTED_PATH} from "../../src/toolchain/testing/bookFixture";
import {ENGINE_KEEPING_PROGRAM_HOST} from "../../src/toolchain/testing/projectFixture";
import type {ProjectFixture} from "../../src/toolchain/testing/projectFixture";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {waitUntil} from "../support/waiting";

const PROD = true;
const SHIM = resolve(__dirname, "..", "support", "siteFetchShim.ts");
const PAGE = "index.html";
const NAME = "Book";
const BROWSER_CACHE_PREFIX = "jsengine-browser-cache-";
const HTTP_OK = 200;
const ANY_FREE_PORT = 0;
const START_TIMEOUT_MS = 20_000;
const HOSTED_NOTE = `${HOSTED_PATH}/${HOSTED_NOTE_FILE}`;
const SCENE_FILE = "scenes/main.scene.json";
const MODEL_FILE = "models/tile.obj";
const MODEL = "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n";
const SCENE = sceneText(
    {name: "camera", components: {LocalPosition: {xyz: [0, 0, 0]}, LocalToWorld: {}, Camera: {}}},
    {name: "tile", components: {LocalPosition: {xyz: [0, 0, -3]}, LocalToWorld: {}, RenderMesh: {mesh: {path: MODEL_FILE}}}},
);
const NEW_GUIDE = "# Start again\n";
const LISTED_VERSIONS = /id="file-versions">([^<]*)</;

interface Answer {
    readonly file: string;
    readonly versionOrNull: string | null;
    readonly status: number;
}

class VersionedSite {
    public readonly answers: Answer[] = [];
    public readonly url: string;
    private readonly server: ReturnType<typeof Bun.serve>;

    public constructor(folder: string) {
        const respond = productionSiteResponder(folder, {headers: {}, versionedCaching: VersionedCaching.Forever});
        this.server = Bun.serve({port: ANY_FREE_PORT, hostname: "127.0.0.1", fetch: async request => this.noted(new URL(request.url), await respond(request))});
        this.url = `http://127.0.0.1:${this.server.port}/`;
    }

    public stop(): void {
        void this.server.stop(true);
    }

    private noted(url: URL, response: Response): Response {
        this.answers.push({file: decodeURIComponent(url.pathname.slice(1)), versionOrNull: url.searchParams.get(FILE_VERSION_PARAMETER), status: response.status});
        return response;
    }
}

class VisitedPage {
    public readonly files: PreloadedFileSource;

    private constructor(private readonly site: VersionedSite, private readonly html: string, public readonly versions: FileVersions) {
        this.files = new PreloadedFileSource({baseUrl: site.url});
    }

    public static async open(site: VersionedSite): Promise<VisitedPage> {
        const html = await (await fetch(site.url + PAGE)).text();
        return new VisitedPage(site, html, pageFileVersions({getElementById: () => ({textContent: LISTED_VERSIONS.exec(html)?.[1] ?? null})}));
    }

    public async statusesOfItsScripts(): Promise<number[]> {
        const named = [...this.html.matchAll(PAGE_RESOURCE_REFERENCE)].map(match => match[1]).filter(reference => reference.includes(`?${FILE_VERSION_PARAMETER}=`));
        const listed = Object.entries(this.versions).map(([file, version]) => versionedUrl(file, version));
        return await Promise.all([...named, ...listed].map(async reference => (await fetch(this.site.url + reference)).status));
    }

    public async openAssets(): Promise<WebProjectAssetFiles> {
        const {assets, preloaded} = await WebProjectAssetFiles.openPreloading(this.files, WEB_PROJECT_DIRECTORY, undefined, this.versions[PROJECT_ASSET_MANIFEST_FILE]);
        await preloaded;
        return assets;
    }
}

class RunningGame {
    public readonly display = new FakeCellDisplay();
    private readonly page: WorldWorkerPage;

    public constructor(workerFile: string, site: VersionedSite, assetListVersionOrNone: string | undefined) {
        const worker = new Worker(workerFile, {type: "module", preload: [SHIM], env: {...process.env, JSENGINE_VERIFY_SITE: site.url}} as WorkerOptions);
        this.page = connectWorldWorker(this.display, worker as unknown as WorldWorker, {name: NAME, assetListVersionOrNone});
    }

    public shows(text: string): Promise<boolean> {
        return waitUntil(() => this.display.shown.includes(text), START_TIMEOUT_MS);
    }

    public showsAFrame(): Promise<boolean> {
        return waitUntil(() => this.display.frames.length > 0, START_TIMEOUT_MS);
    }

    public stop(): void {
        this.page.stop();
    }
}

async function build(project: ProjectFixture): Promise<void> {
    await buildWebSite({target: "web", project: project.folder, prod: PROD, regenerate: false});
}

async function failureOf(load: Promise<unknown>): Promise<string> {
    return load.then(() => "", (error: Error) => error.message);
}

async function checkRebuiltSite(project: ProjectFixture, siteFolder: string, browserCache: string): Promise<void> {
    const site = new VersionedSite(siteFolder), games: RunningGame[] = [];
    const startGame = (folder: string, page: VisitedPage): RunningGame => {
        const game = new RunningGame(join(folder, webBundleFile(webWorkerBundle(projectSlug(project.folder), "cells"))), site, page.versions[PROJECT_ASSET_MANIFEST_FILE]);
        games.push(game);
        return game;
    };
    try {
        cpSync(siteFolder, browserCache, {recursive: true});
        const oldPage = await VisitedPage.open(site), oldAssets = await oldPage.openAssets();
        const started = startGame(browserCache, oldPage);
        expect(await started.showsAFrame(), `a game of the page starts (${started.display.shown.join(" | ")})`);
        const unversioned = site.answers.filter(({file, versionOrNull}) => file !== PAGE && versionOrNull === null).map(({file}) => file);
        expect(unversioned.length === 0, `everything but the page is asked for by version (${unversioned.join(", ")})`);

        project.write(GUIDE_FILE, NEW_GUIDE);
        await build(project);

        const refusal = await failureOf(oldAssets.ensureLoaded([GUIDE_FILE]));
        expect(refusal === OUTDATED_PAGE_TEXT, `the old page is refused the changed file (${refusal})`);
        expect(oldPage.files.isPending(GUIDE_FILE), "and has nothing of the new one");
        await oldAssets.ensureLoaded([HOSTED_NOTE]);
        expect(oldPage.files.readText(HOSTED_NOTE) === "one tile\n", "a file that did not change still arrives on the old page");
        expect(!started.display.shown.some(text => text.startsWith("error")), "the game that was running goes on");

        const answersBefore = site.answers.length, cached = startGame(browserCache, oldPage);
        expect(await cached.shows(`error: Could not start ${NAME}: ${OUTDATED_PAGE_TEXT}`), `an old page out of the browser's cache says that it is out of date (${cached.display.shown.join(" | ")})`);
        const asked = site.answers.slice(answersBefore);
        expect(asked.length === 1 && asked[0].file === PROJECT_ASSET_MANIFEST_FILE && asked[0].status === OUTDATED_FILE_STATUS, `after asking for the asset list only (${asked.map(({file, status}) => `${file} ${status}`).join(", ")})`);

        const newPage = await VisitedPage.open(site), statuses = await newPage.statusesOfItsScripts(), newAssets = await newPage.openAssets();
        expect(statuses.length > Object.keys(newPage.versions).length && statuses.every(status => status === HTTP_OK), `a new page gets all the files it names (${statuses.join(", ")})`);
        await newAssets.ensureLoaded([GUIDE_FILE, HOSTED_NOTE]);
        expect(newPage.files.readText(GUIDE_FILE) === NEW_GUIDE, "and the changed file as it is now");
        const restarted = startGame(siteFolder, newPage);
        expect(await restarted.showsAFrame(), `and its game starts (${restarted.display.shown.join(" | ")})`);
    } finally {
        for (const game of games) game.stop();
        site.stop();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    const project = bookProject(), siteFolder = join(webDistOf(PROD), projectSlug(project.folder));
    try {
        project.write(SCENE_FILE, SCENE);
        project.write(MODEL_FILE, MODEL);
        writeGeneratedFiles(project.folder, ENGINE_KEEPING_PROGRAM_HOST);
        await build(project);
        await inTemporaryFolder(BROWSER_CACHE_PREFIX, browserCache => checkRebuiltSite(project, siteFolder, browserCache));
    } finally {
        rmSync(siteFolder, {recursive: true, force: true});
        project.dispose();
    }
    finishTest("site file versions");
}

void main();
