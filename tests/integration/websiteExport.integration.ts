import {cpSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync} from "fs";
import {join, resolve} from "path";
import {gunzipSync} from "zlib";
import {errorText} from "../../src/engine/debugging/errorText";
import {RENDER_BACKEND_KINDS} from "../../src/engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../src/engine/rendering/renderBackend";
import {IN_PAGE_PROJECTS_FOLDER, IN_PAGE_PROJECTS_MANIFEST_FILE} from "../../src/editor/project/inPageProjects";
import type {InPageProjectsManifest} from "../../src/editor/project/inPageProjects";
import {PROJECT_WEBSITE_ROUTE, WebsiteStep} from "../../src/editor/project/websiteExportApi";
import type {WebsiteStepResult} from "../../src/editor/project/websiteExportApi";
import {ISOLATION_HEADERS} from "../../src/hosts/desktop";
import {buildWebSite} from "../../src/toolchain/build/webBuild";
import {exampleFilesDocument} from "../../src/toolchain/inPage/exampleFiles";
import {projectFilePaths} from "../../src/toolchain/inPage/memoryProject";
import {projectSlug} from "../../src/toolchain/projectLayout";
import {editorAppFolder} from "../../src/toolchain/projectSites";
import {Chromium, installedChromiumOrNone} from "../support/inPageEditor/chromium";
import type {PressedKey} from "../support/inPageEditor/chromium";
import {EditorPage} from "../support/inPageEditor/editorPage";
import {HOSTILE_ATTEMPTS, HOSTILE_RESULT, hostileScript} from "../support/inPageEditor/hostileProject";
import {downloadedFile, unpack} from "../support/inPageEditor/keptProjects";
import {PlainWebHost} from "../support/inPageEditor/plainWebHost";
import {RecordedSites} from "../support/inPageEditor/recordedSites";
import {expect, finishTest, log, skipFile, skippedWithoutProjectBuilds, skipPart} from "../support/integrationReport";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {sleep} from "../support/waiting";

interface Game {
    readonly name: string;
    readonly folder: string;
    readonly holdsStill: boolean;
    readonly keys: readonly PressedKey[];
}

const ROOT = resolve(__dirname, "..", "..");
const PROD = true;
const PICTURES_FOLDER = process.env.JSENGINE_PICTURES;
const RIGHT: PressedKey = {key: "ArrowRight", code: "ArrowRight", keyCode: 39}, DOWN: PressedKey = {key: "ArrowDown", code: "ArrowDown", keyCode: 40}, ENTER: PressedKey = {key: "Enter", code: "Enter", keyCode: 13};
const GAMES: readonly Game[] = [
    {name: "first-game", folder: "docs/examples/first-game", holdsStill: true, keys: [RIGHT]},
    {name: "first-game-blueprints", folder: "docs/examples/first-game-blueprints", holdsStill: true, keys: [RIGHT]},
    {name: "marble", folder: "demo/marble", holdsStill: false, keys: [DOWN, ENTER]},
];
const BACKENDS_WITH_HEADERS: readonly RenderBackendKind[] = ["pixels"];
const FIRST_VISIT = 1, MOST_VISITS_WITHOUT_HEADERS = 5;
const HOSTILE = "hostile";
const SCORE_SCRIPT = "scripts/scoreText.ts";
const NORMAL = "normal", EXPORTED = "exported", FRAMED = "framed";
const OTHER_PROJECTS_SECRET = "written-in-another-project", BROWSER_SECRET = "kept-in-the-browser";
const ONLINE_QUESTION = "/__online/";
const GZIP_PART = /\.gz\.part\d+$/;
const WALK_MS = 300;
const GAME_START_MS = 3_000;
const EXPORT_DEADLINE_MS = 90_000;
const ATTEMPTS_DEADLINE_MS = 90_000;
const SOUND_DEADLINE_MS = 15_000;
const LATE_REQUESTS_MS = 1_500;
const QUICK_ANSWER_MS = 2_000;
const WHOLE_PAGE = {x: 0, y: 0, width: 1400, height: 760};
const COUNT_SOUNDS = "{const start = AudioBufferSourceNode.prototype.start; window.startedSounds = 0; AudioBufferSourceNode.prototype.start = function (...args) { window.startedSounds++; return start.apply(this, args); };}";

async function built(project: string, siteFolder: string): Promise<string> {
    await buildWebSite({target: "web", project, prod: PROD, regenerate: false, siteFolder});
    return join(siteFolder, projectSlug(project));
}

function addHostileExample(editorFolder: string, hostile: string): void {
    const inPage = join(editorFolder, IN_PAGE_PROJECTS_FOLDER), manifestFile = join(inPage, IN_PAGE_PROJECTS_MANIFEST_FILE), folder = join(ROOT, GAMES[0].folder), filesUrl = `examples/${HOSTILE}-test.json`;
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as InPageProjectsManifest;
    const files = Object.fromEntries(projectFilePaths(folder).map(path => [path, new Uint8Array(readFileSync(join(folder, path)))]));
    files["scripts/hostile.ts"] = new TextEncoder().encode(hostile);
    files[SCORE_SCRIPT] = new TextEncoder().encode(`import "./hostile";\n${new TextDecoder().decode(files[SCORE_SCRIPT])}`);
    writeFileSync(join(inPage, filesUrl), JSON.stringify(exampleFilesDocument(files)));
    writeFileSync(manifestFile, JSON.stringify({...manifest, examples: [...manifest.examples, {name: HOSTILE, title: HOSTILE, description: HOSTILE, filesUrl}]}));
}

async function keepPicture(browser: Chromium, name: string): Promise<void> {
    if (PICTURES_FOLDER === undefined) return;
    mkdirSync(PICTURES_FOLDER, {recursive: true});
    writeFileSync(join(PICTURES_FOLDER, `${name}.png`), Buffer.from(await browser.picture(), "base64"));
}

function filesUnder(folder: string): string[] {
    return readdirSync(folder, {recursive: true}).map(String).filter(path => statSync(join(folder, path)).isFile()).sort();
}

function textOf(folder: string, path: string): string {
    const bytes = readFileSync(join(folder, path));
    return (GZIP_PART.test(path) ? gunzipSync(bytes) : bytes).toString("latin1");
}

async function exported(browser: Chromium, editor: EditorPage, {name}: Game, downloads: string, folder: string): Promise<void> {
    await editor.open(name, "pixels");
    rmSync(downloads, {recursive: true, force: true});
    mkdirSync(downloads);
    const started = performance.now();
    await editor.exportWebsite();
    await sleep(QUICK_ANSWER_MS / 10);
    const asked = performance.now(), answered = (await editor.ask("GET", "files")).ok, waitedMs = performance.now() - asked;
    expect(answered && waitedMs < QUICK_ANSWER_MS, `${name}: the editor answers after ${Math.round(waitedMs)} ms while the website is made`);
    const zip = await downloadedFile(downloads, EXPORT_DEADLINE_MS);
    expect(zip !== undefined, `${name}: File > Export Game as a Website saves a zip after ${Math.round(performance.now() - started)} ms`);
    await keepPicture(browser, `${name}-exported`);
    if (zip === undefined) return;
    unpack(zip, folder);
    log(`${name}: the zip has ${statSync(zip).size} bytes`);
}

function checkFiles({name}: Game, normal: string, website: string): void {
    const expected = [...filesUnder(normal), "_headers", ".nojekyll"].sort(), made = filesUnder(website);
    expect(JSON.stringify(made) === JSON.stringify(expected), `${name}: the website has the ${expected.length} files of the normal build`);
    const revealing = made.filter(path => [OTHER_PROJECTS_SECRET, BROWSER_SECRET, "projects-in-memory", "exported-projects"].some(secret => textOf(website, path).includes(secret)));
    expect(revealing.length === 0, `${name}: nothing of other projects or the browser is in it${revealing.length === 0 ? "" : `, except in ${revealing.join(", ")}`}`);
    const scriptBytes = (folder: string) => filesUnder(folder).filter(path => path.endsWith(".js")).reduce((sum, path) => sum + statSync(join(folder, path)).size, 0);
    log(`${name}: ${scriptBytes(website)} bytes of scripts, ${scriptBytes(normal)} in the normal build`);
}

async function gameStarted(browser: Chromium, backend: RenderBackendKind): Promise<boolean> {
    return await browser.evaluate<boolean>(`document.documentElement.dataset.renderBackend === ${JSON.stringify(backend)} && document.querySelector("#status.error") === null`);
}

async function visitsUntilIsolated(browser: Chromium, address: string, mostVisits: number): Promise<number | undefined> {
    for (let visit = FIRST_VISIT; visit <= mostVisits; visit++) {
        browser.errors.splice(0);
        await browser.open(address);
        await sleep(GAME_START_MS);
        if (await browser.evaluate<boolean>("crossOriginIsolated")) return visit;
    }
    return undefined;
}

async function playedAt(browser: Chromium, editor: EditorPage, game: Game, address: string, backend: RenderBackendKind, mostVisits: number): Promise<string> {
    const visits = await visitsUntilIsolated(browser, `${address}?backend=${backend}`, mostVisits);
    expect(await editor.until(() => gameStarted(browser, backend)), `${address}: ${game.name} starts on ${backend}`);
    expect(visits !== undefined, `${address}: the page is isolated, so the game can share memory, on visit ${visits ?? `${mostVisits} or later`}`);
    return game.holdsStill ? await editor.stillPicture(WHOLE_PAGE) : await browser.picture(WHOLE_PAGE);
}

async function checkPlays(browser: Chromium, editor: EditorPage, game: Game, host: PlainWebHost, backends: readonly RenderBackendKind[], mostVisits: number): Promise<void> {
    for (const backend of backends) {
        const expected = await playedAt(browser, editor, game, `${host.address}/${NORMAL}/${game.name}/`, backend, mostVisits);
        const shown = await playedAt(browser, editor, game, `${host.address}/${EXPORTED}/${game.name}/`, backend, mostVisits);
        if (game.holdsStill) expect(shown === expected, `${game.name} on ${backend}: the first picture is the one of the normal build`);
        await browser.click(WHOLE_PAGE.width / 2, WHOLE_PAGE.height / 2);
        for (const key of game.keys) await browser.press(key, WALK_MS);
        expect(await editor.changesFrom(WHOLE_PAGE, shown), `${game.name} on ${backend}: it can be played`);
        if (game.name === "marble") expect(await editor.until(async () => await browser.evaluate<number>("window.startedSounds") > 0, SOUND_DEADLINE_MS), "marble: its sounds start");
        expect(browser.errors.length === 0, `${game.name} on ${backend}: no errors${browser.errors.length === 0 ? "" : `, but ${browser.errors.join("; ")}`}`);
        await keepPicture(browser, `${game.name}-website-${backend}`);
    }
}

async function checkInsideAnotherPage(browser: Chromium, editor: EditorPage, game: Game, gameHost: PlainWebHost, siteFolder: string): Promise<void> {
    const site = join(siteFolder, FRAMED);
    mkdirSync(site, {recursive: true});
    const frameOf = (kind: string) => `<body style="margin:0;background:#fff"><iframe allow="autoplay; fullscreen *; gamepad" style="border:0;width:100vw;height:100vh" src="${gameHost.address.replace("127.0.0.1", "localhost")}/${kind}/${game.name}/?backend=pixels"></iframe>`;
    for (const kind of [NORMAL, EXPORTED]) writeFileSync(join(site, `${kind}.html`), frameOf(kind));
    const outside = new PlainWebHost(site);
    try {
        const pictures: string[] = [];
        for (const kind of [NORMAL, EXPORTED]) {
            await browser.open(`${outside.address}/${kind}.html`);
            await sleep(GAME_START_MS * 2);
            pictures.push(await editor.stillPicture(WHOLE_PAGE));
        }
        await keepPicture(browser, `${game.name}-inside-another-page`);
        expect(pictures[0] === pictures[1], `${game.name} inside a page of another site shows what the normal build shows there`);
        await browser.click(WHOLE_PAGE.width / 2, WHOLE_PAGE.height / 2);
        await browser.press(RIGHT, WALK_MS);
        expect(await editor.changesFrom(WHOLE_PAGE, pictures[1]), `${game.name} can be played inside a page of another site`);
    } finally {
        outside.stop();
    }
}

async function stepResult(editor: EditorPage, step: WebsiteStep): Promise<WebsiteStepResult> {
    return JSON.parse((await editor.ask("POST", PROJECT_WEBSITE_ROUTE, JSON.stringify({step}), EXPORT_DEADLINE_MS)).text) as WebsiteStepResult;
}

async function checkErrorsNameTheirPlace(editor: EditorPage): Promise<void> {
    await editor.open(GAMES[0].name, "pixels");
    await editor.replaceInFile(SCORE_SCRIPT, "`Score: ", "`Score: ` + ");
    const {errors} = await stepResult(editor, WebsiteStep.Code);
    expect(errors.some(error => new RegExp(`^${SCORE_SCRIPT}:\\d+ `).test(error)), `a mistake in a script is named with its file and line: ${errors.join(" | ")}`);
    await editor.replaceInFile(SCORE_SCRIPT, "`Score: ` + ", "`Score: ");
}

async function checkHostileListing(browser: Chromium, editor: EditorPage, sites: RecordedSites): Promise<void> {
    await editor.open(HOSTILE, "pixels");
    await sleep(ATTEMPTS_DEADLINE_MS / 10);
    await stepResult(editor, WebsiteStep.Code);
    sites.takeAsked();
    browser.consoleLines.splice(0);
    const listing = await stepResult(editor, WebsiteStep.Files), outcomes = new Map<string, {readonly refused?: string}>();
    await sleep(LATE_REQUESTS_MS);
    for (const line of browser.consoleLines) if (line.startsWith(HOSTILE_RESULT)) outcomes.set(...JSON.parse(line.slice(HOSTILE_RESULT.length)) as [string, {readonly refused?: string}]);
    const succeeded = [...outcomes].filter(([name, {refused}]) => name in HOSTILE_ATTEMPTS && refused === undefined).map(([name]) => name), asked = sites.takeAsked();
    log(`a hostile project: ${outcomes.size} attempts answered while its files were listed, and the listing said ${listing.errors.join(" ") || "nothing"}`);
    expect(succeeded.length === 0, `code that runs while the files are listed reaches nothing${succeeded.length === 0 ? "" : `, except ${succeeded.join(", ")}`}`);
    expect(asked.length === 0, `it sends no requests${asked.length === 0 ? "" : `, except ${asked.join(", ")}`}`);
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    const executable = installedChromiumOrNone();
    if (executable === undefined) {
        skipFile("no Chromium browser is installed; JSENGINE_CHROMIUM can name one");
        return;
    }
    await inTemporaryFolder("jsengine-website-export-", async folder => {
        const editorSite = join(folder, "editor-site"), editorCopy = join(editorSite, projectSlug(editorAppFolder())), hosted = join(folder, "hosted"), buildFolder = join(realpathSync(folder), "built");
        cpSync(await built(editorAppFolder(), buildFolder), editorCopy, {recursive: true});
        for (const game of GAMES) cpSync(await built(join(ROOT, game.folder), buildFolder), join(hosted, NORMAL, game.name), {recursive: true});
        const sites = new RecordedSites(editorSite), browser = await Chromium.start(executable), editor = new EditorPage(browser, sites.site), downloads = join(folder, "downloads");
        addHostileExample(editorCopy, hostileScript(sites.site, sites.otherSite));
        const withoutHeaders = new PlainWebHost(hosted), withHeaders = new PlainWebHost(hosted, ISOLATION_HEADERS);
        const attempt = (check: Promise<void>) => check.catch(error => expect(false, errorText(error)));
        try {
            await browser.call("Page.addScriptToEvaluateOnNewDocument", {source: COUNT_SOUNDS});
            await browser.keepDownloadsIn(downloads);
            await editor.open(GAMES[1].name, "pixels");
            await editor.ask("PUT", "file/notes/private.txt", OTHER_PROJECTS_SECRET);
            await browser.evaluate(`localStorage.setItem("private", ${JSON.stringify(BROWSER_SECRET)})`);
            const hasGraphicsDevice = await browser.evaluate<boolean>("navigator.gpu === undefined ? false : navigator.gpu.requestAdapter().then(adapter => adapter !== null)");
            if (!hasGraphicsDevice) skipPart("websites on gpu", "this browser has no graphics device");
            const backends = RENDER_BACKEND_KINDS.filter(backend => backend !== "gpu" || hasGraphicsDevice);
            for (const game of GAMES) {
                const website = join(hosted, EXPORTED, game.name);
                await attempt(exported(browser, editor, game, downloads, website).then(() => checkFiles(game, join(hosted, NORMAL, game.name), website)));
            }
            await attempt(checkErrorsNameTheirPlace(editor));
            await attempt(checkHostileListing(browser, editor, sites));
            for (const host of [withoutHeaders, withHeaders]) {
                for (const game of GAMES) await attempt(checkPlays(browser, editor, game, host, host === withoutHeaders ? backends : BACKENDS_WITH_HEADERS, host === withoutHeaders ? MOST_VISITS_WITHOUT_HEADERS : FIRST_VISIT));
                const missing = host.missing.filter(path => path.startsWith(`/${EXPORTED}/`) && !path.includes(ONLINE_QUESTION));
                expect(missing.length === 0, `no file of a website is missing${missing.length === 0 ? "" : `, except ${missing.join(", ")}`}`);
            }
            await attempt(checkInsideAnotherPage(browser, editor, GAMES[0], withoutHeaders, folder));
        } finally {
            await browser.close();
            for (const server of [sites, withoutHeaders, withHeaders]) server.stop();
        }
    });
    finishTest("website export");
}

void main();
