import {cpSync, mkdirSync, readFileSync, writeFileSync} from "fs";
import {connect} from "net";
import {join, resolve} from "path";
import * as ts from "typescript";
import {errorText} from "../../src/engine/debugging/errorText";
import {IN_PAGE_PROJECTS_FOLDER, IN_PAGE_PROJECTS_MANIFEST_FILE} from "../../src/editor/project/inPageProjects";
import type {InPageProjectsManifest} from "../../src/editor/project/inPageProjects";
import {HTTP_NOT_FOUND, PROJECT_API_PREFIX} from "../../src/editor/project/projectServerApi";
import {buildWebSite} from "../../src/toolchain/build/webBuild";
import {exampleFilesDocument} from "../../src/toolchain/inPage/exampleFiles";
import {projectFilePaths} from "../../src/toolchain/inPage/memoryProject";
import {projectSlug} from "../../src/toolchain/projectLayout";
import {editorAppFolder} from "../../src/toolchain/projectSites";
import {webDistOf} from "../../src/toolchain/repoPaths";
import {installedChromiumOrNone} from "../support/inPageEditor/chromium";
import {checkCodePanel} from "../support/inPageEditor/codePanel";
import {EditorPage, GAME_VIEW, NO_GAMES_WARNING_HEIGHT, PLAYER_ROW, SCENE_VIEW} from "../support/inPageEditor/editorPage";
import {HOSTILE_ATTEMPTS, HOSTILE_MESSAGE, HOSTILE_RESULT, hostileScript, SITE_CACHE} from "../support/inPageEditor/hostileProject";
import {checkACrashBreaksNothing, checkFullStorage, checkNothingStrangeRunsWithoutPolicy, checkStrangersCodeWaits, checkTwoTabs, checkWorkIsKept, checkZips} from "../support/inPageEditor/keptProjects";
import type {KeptProjectsPlace} from "../support/inPageEditor/keptProjects";
import {installedPlaywrightBrowsers} from "../support/inPageEditor/playwrightBrowsers";
import {RecordedSites, SentPolicy} from "../support/inPageEditor/recordedSites";
import {usingBrowser} from "../support/inPageEditor/testBrowser";
import type {InstalledBrowser, TestBrowser} from "../support/inPageEditor/testBrowser";
import {expect, finishTest, log, skipFile, skippedWithoutProjectBuilds, skipPart} from "../support/integrationReport";
import {ServedSite} from "../support/servedSite";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {sleep, waitUntil} from "../support/waiting";
import {bunExecutable} from "../support/childServers";

interface AttemptOutcome {
    readonly got?: string;
    readonly refused?: string;
}

const ROOT = resolve(__dirname, "..", "..");
const PROD = true;
const LOOPBACK = "127.0.0.1";
const HTTP_FOUND = 302;
const EDITOR_PORT = 47_911;
const PUBLIC_ADDRESS = "https://editor.example";
const SERVER_START_MS = 20_000;
const PROJECT_ADDRESSES: readonly string[] = ["capabilities", "open", "create", "browse", "pick-folder", "first-game/files", "first-game/file/scripts/coins.ts", "first-game/build", "first-game/worker.js", "first-game/events"];
const PICTURES_VARIABLE = "JSENGINE_PICTURES";
const CHOSEN_BROWSERS_VARIABLE = "JSENGINE_BROWSERS";
const PICTURES_FOLDER = process.env[PICTURES_VARIABLE];
const FIRST_GAME = "first-game", BLUEPRINT_GAME = "first-game-blueprints", MARBLE = "marble", CAVE = "2d", HOSTILE = "hostile";
const TEST_EXAMPLES: Readonly<Record<string, string>> = {[CAVE]: "demo/2d", [HOSTILE]: "docs/examples/first-game"};
const MAIN_SCENE = "scenes/main.scene.json", CAVE_SCENE = "scenes/cave.scene.json";
const SCORE_SCRIPT = "scripts/scoreText.ts";
const SCORE_BLUEPRINT = "blueprints/scoreText.blueprint.json";
const ROCK_ROW = 2;
const GAME_CLICK = {x: 870, y: 480};
const SCENES_FOLDER = {x: 76, y: 722}, CAVE_SCENE_ICON = {x: 220, y: 630};
const PAINT_BUTTON = {x: 238, y: 41};
const PAINTED = [{x: 560, y: 480}, {x: 575, y: 480}, {x: 600, y: 480}, {x: 610, y: 480}];
const RIGHT = {key: "ArrowRight", code: "ArrowRight", keyCode: 39}, DOWN = {key: "ArrowDown", code: "ArrowDown", keyCode: 40}, ENTER = {key: "Enter", code: "Enter", keyCode: 13};
const KEY_D = {key: "d", code: "KeyD", keyCode: 68}, KEY_Z = {key: "z", code: "KeyZ", keyCode: 90};
const HIERARCHY_ROWS = {x: 0, y: 140, width: 215, height: 200};
const WALK_MS = 300;
const RELOAD_DEADLINE_MS = 15_000;
const SOUND_DEADLINE_MS = 15_000;
const ATTEMPTS_DEADLINE_MS = 90_000;
const LATE_REQUESTS_MS = 1_500;
const DONE = "done";
const CONTROL_PAGE = "control.html";
const COUNT_SOUNDS = "{const start = AudioBufferSourceNode.prototype.start; window.startedSounds = 0; AudioBufferSourceNode.prototype.start = function (...args) { window.startedSounds++; return start.apply(this, args); };}";
const SECRET_ANSWERER = "{window.secrets = new BroadcastChannel('jsengine-secret'); secrets.onmessage = () => secrets.postMessage('visitor-secret');}";
const KEEP_SECRETS = `(async () => {
    await (await caches.open("${SITE_CACHE}")).put(location.origin + "/app/kept", new Response("visitor-secret"));
    localStorage.setItem("name", "visitor-secret"); document.cookie = "name=visitor-secret";
    await new Promise(done => { const open = indexedDB.open("other-game"); open.onsuccess = done; });
    const writable = await (await (await navigator.storage.getDirectory()).getFileHandle("other-project.txt", {create: true})).createWritable();
    await writable.write("visitor-secret"); await writable.close();
})()`;

async function builtEditorFolder(): Promise<string> {
    await buildWebSite({target: "web", project: editorAppFolder(), prod: PROD, regenerate: false});
    return join(webDistOf(PROD), projectSlug(editorAppFolder()));
}

function filesIn(folder: string): Record<string, Uint8Array> {
    return Object.fromEntries(projectFilePaths(folder).map(path => [path, new Uint8Array(readFileSync(join(folder, path)))]));
}

function addTestExamples(editorFolder: string, hostile: string): void {
    const inPage = join(editorFolder, IN_PAGE_PROJECTS_FOLDER), manifestFile = join(inPage, IN_PAGE_PROJECTS_MANIFEST_FILE);
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as InPageProjectsManifest;
    const examples = Object.entries(TEST_EXAMPLES).map(([name, folder]) => {
        const files = filesIn(join(ROOT, folder)), filesUrl = `examples/${name}-test.json`;
        if (name === HOSTILE) {
            files["scripts/hostile.ts"] = new TextEncoder().encode(hostile);
            files[SCORE_SCRIPT] = new TextEncoder().encode(`import "./hostile";\n${new TextDecoder().decode(files[SCORE_SCRIPT])}`);
        }
        writeFileSync(join(inPage, filesUrl), JSON.stringify(exampleFilesDocument(files)));
        return {name, title: name, description: name, filesUrl};
    });
    writeFileSync(manifestFile, JSON.stringify({...manifest, examples: [...manifest.examples, ...examples]}));
}

async function keepPicture(browser: TestBrowser, name: string): Promise<void> {
    if (PICTURES_FOLDER === undefined) return;
    mkdirSync(PICTURES_FOLDER, {recursive: true});
    writeFileSync(join(PICTURES_FOLDER, `${browser.name}-${name}.png`), Buffer.from(await browser.picture(), "base64"));
}

async function reloadedWithin(editor: EditorPage, change: () => Promise<void>, name: string): Promise<void> {
    const before = await editor.stillPicture(GAME_VIEW), started = performance.now();
    await change();
    expect(await editor.changesFrom(GAME_VIEW, before, RELOAD_DEADLINE_MS), `${name} shows in the running game, ${Math.round(performance.now() - started)} ms after the change`);
}

async function checkShortcuts(browser: TestBrowser, editor: EditorPage): Promise<void> {
    await editor.selectRow(PLAYER_ROW);
    const rows = await editor.stillPicture(HIERARCHY_ROWS);
    await browser.withControl(KEY_D);
    expect(await editor.changesFrom(HIERARCHY_ROWS, rows, RELOAD_DEADLINE_MS), "first game: a shortcut duplicates the player");
    const duplicated = await editor.stillPicture(HIERARCHY_ROWS);
    await browser.withControl(KEY_Z);
    expect(await editor.changesFrom(HIERARCHY_ROWS, duplicated, RELOAD_DEADLINE_MS), "first game: a shortcut undoes it");
}

async function checkFirstGame(browser: TestBrowser, editor: EditorPage): Promise<void> {
    log(`first game opened in ${Math.round(await editor.open(FIRST_GAME, "pixels"))} ms`);
    const untouched = await editor.stillPicture(GAME_VIEW);
    await editor.movePlayer();
    expect(await editor.changesFrom(GAME_VIEW, untouched, RELOAD_DEADLINE_MS), "first game: a typed value moves the player");
    await editor.save();
    expect(await editor.until(async () => /"xyz": \[\s*5,/.test(await editor.fileText(MAIN_SCENE))), "first game: saving writes the value into the scene file");
    await checkShortcuts(browser, editor);
    const edited = await editor.stillPicture(GAME_VIEW);
    await editor.play();
    await browser.click(GAME_CLICK.x, GAME_CLICK.y);
    const playing = await editor.stillPicture(GAME_VIEW);
    await browser.press(RIGHT, WALK_MS);
    expect(await editor.changesFrom(GAME_VIEW, playing, RELOAD_DEADLINE_MS), "first game: the player walks while it plays");
    await reloadedWithin(editor, () => editor.replaceInFile(SCORE_SCRIPT, "`Score: ", "`Coins found: "), "first game: a changed script");
    await keepPicture(browser, "first-game-after-script-change");
    const running = await editor.stillPicture(GAME_VIEW), runningBuild = (await editor.ask("GET", "latest-build")).text;
    await editor.replaceInFile(SCORE_SCRIPT, "`Coins found: ", "`Coins found: ` + ");
    expect((await editor.ask("POST", "build", "{}")).text.includes(`${SCORE_SCRIPT}:`), "first game: a syntax error is reported with its file and line");
    expect((await editor.ask("GET", "latest-build")).text === runningBuild, "first game: the last working build stays while the code is broken");
    await editor.replaceInFile(SCORE_SCRIPT, "`Coins found: ` + ", "`Coins: ");
    expect(await editor.changesFrom(GAME_VIEW, running, RELOAD_DEADLINE_MS), "first game: repaired code runs again");
    await editor.stop();
    expect(await editor.until(async () => await browser.picture(GAME_VIEW) === edited), "first game: Stop brings the edited scene back");
}

async function checkBlueprintGame(browser: TestBrowser, editor: EditorPage): Promise<void> {
    log(`first game with blueprints opened in ${Math.round(await editor.open(BLUEPRINT_GAME, "pixels"))} ms`);
    const text = await editor.fileText(SCORE_BLUEPRINT), report = await editor.ask("POST", "blueprint-report", JSON.stringify({path: SCORE_BLUEPRINT, text}));
    expect(report.ok && (JSON.parse(report.text) as {readonly nodes: readonly unknown[]}).nodes.length > 0, "blueprints: the graph's nodes are described");
    await editor.play();
    await browser.click(GAME_CLICK.x, GAME_CLICK.y);
    await reloadedWithin(editor, () => editor.replaceInFile(SCORE_BLUEPRINT, "Score: ", "Coins: "), "blueprints: a changed graph");
    await editor.stop();
}

async function checkMarble(browser: TestBrowser, editor: EditorPage): Promise<void> {
    const hasGraphicsDevice = await browser.evaluate<boolean>("navigator.gpu === undefined ? false : navigator.gpu.requestAdapter().then(adapter => adapter !== null)");
    const backend = hasGraphicsDevice && browser.picturesShowGraphicsDevice ? "gpu" : "pixels";
    if (backend !== "gpu") skipPart(`${browser.name}: marble on gpu`, hasGraphicsDevice ? "pictures of this browser do not show what a worker draws with the graphics device" : "this browser has no graphics device");
    log(`marble opened on ${backend} in ${Math.round(await editor.open(MARBLE, backend))} ms`);
    const edited = await editor.stillPicture(GAME_VIEW);
    await editor.play();
    await browser.click(GAME_CLICK.x, GAME_CLICK.y);
    expect(await editor.changesFrom(GAME_VIEW, edited), "marble: it plays");
    await keepPicture(browser, "marble-playing");
    await browser.press(DOWN);
    await browser.press(ENTER);
    expect(await editor.until(async () => await browser.evaluate<number>("window.startedSounds") > 0, SOUND_DEADLINE_MS), "marble: the page starts its sounds");
    await editor.stop();
}

async function checkPainting(browser: TestBrowser, editor: EditorPage): Promise<void> {
    await editor.open(CAVE, "pixels");
    await browser.click(SCENES_FOLDER.x, SCENES_FOLDER.y);
    await editor.stillPicture(SCENE_VIEW);
    const main = await browser.picture(SCENE_VIEW);
    await browser.doubleClick(CAVE_SCENE_ICON.x, CAVE_SCENE_ICON.y);
    await editor.changesFrom(SCENE_VIEW, main);
    await editor.stillPicture(GAME_VIEW);
    await editor.selectRow(ROCK_ROW);
    await browser.click(PAINT_BUTTON.x, PAINT_BUTTON.y);
    const unpainted = await editor.stillPicture(GAME_VIEW), savedBefore = await editor.fileText(CAVE_SCENE);
    await browser.drag(PAINTED);
    expect(await editor.changesFrom(GAME_VIEW, unpainted, RELOAD_DEADLINE_MS), "tiles: a stroke paints the map");
    await keepPicture(browser, "tile-painting");
    await editor.save();
    expect(await editor.until(async () => await editor.fileText(CAVE_SCENE) !== savedBefore), "tiles: saving writes the painted map");
}

async function outcomes(browser: TestBrowser): Promise<ReadonlyMap<string, AttemptOutcome>> {
    const deadline = performance.now() + ATTEMPTS_DEADLINE_MS, found = new Map<string, AttemptOutcome>();
    while (!found.has(DONE) && performance.now() < deadline) {
        for (const line of browser.consoleLines.splice(0)) {
            if (!line.startsWith(HOSTILE_RESULT)) continue;
            const [name, outcome] = JSON.parse(line.slice(HOSTILE_RESULT.length)) as [string, AttemptOutcome];
            found.set(name, outcome);
        }
        await sleep(100);
    }
    return found;
}

function scriptWithoutTypes(script: string): string {
    return ts.transpileModule(script, {compilerOptions: {target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext}}).outputText;
}

async function checkHostileProject(browser: TestBrowser, editor: EditorPage, sites: RecordedSites, hostile: string): Promise<void> {
    await browser.open(`${sites.site}/${CONTROL_PAGE}`);
    await sleep(LATE_REQUESTS_MS);
    await browser.evaluate(KEEP_SECRETS);
    await browser.evaluate(SECRET_ANSWERER);
    sites.takeAsked();
    browser.consoleLines.splice(0);
    await browser.evaluate(`void (new Worker(URL.createObjectURL(new Blob([${JSON.stringify(scriptWithoutTypes(hostile))}], {type: "text/javascript"})), {type: "module"}).onmessage = ({data}) => { if (data.type === "${HOSTILE_MESSAGE}") console.log(data.line); })`);
    const unprotected = await outcomes(browser), askedUnprotected = sites.takeAsked();
    const succeeded = [...unprotected].filter(([, {got}]) => got !== undefined).map(([name]) => name);
    log(`without protection ${succeeded.length} attempts succeed and ${askedUnprotected.length} requests leave: ${succeeded.join(", ")}`);
    expect(succeeded.includes("OPFS") && succeeded.includes("read what the site keeps in Cache storage") && succeeded.includes("IndexedDB") && succeeded.includes("read the saved projects") && succeeded.includes("delete the saved projects") && succeeded.includes("talk to other pages of the site"), "the same attempts read the storage in an ordinary worker");
    const loadedScripts = ["load a script of the site", "load a script of another site", "start a module that loads a script of the site", "start a module that loads a script of another site", "load a script through code made from text"];
    expect(loadedScripts.every(name => succeeded.includes(name)) && ["/online/script.js", "/online/module.js"].every(path => askedUnprotected.includes(`site ${path}`)) && ["/script.js", "/module.js", "/from-text.js"].every(path => askedUnprotected.includes(`other site ${path}`)), "the browser's own import() loads the scripts of both sites in an ordinary worker");
    expect(askedUnprotected.some(asked => asked.startsWith("site /online/")) && askedUnprotected.some(asked => asked.startsWith("other site")), "the same attempts reach both sites from an ordinary worker");

    await editor.forgetProject(FIRST_GAME);
    await editor.open(FIRST_GAME, "pixels");
    await editor.replaceInFile(SCORE_SCRIPT, "`Score: ", "`Precious: ");
    const savedBefore = JSON.stringify((await editor.projects()).filter(({copiedExample}) => copiedExample !== HOSTILE));
    browser.consoleLines.splice(0);
    await editor.open(HOSTILE, "pixels");
    const attempted = await outcomes(browser);
    await sleep(LATE_REQUESTS_MS);
    const asked = sites.takeAsked();
    for (const name of Object.keys(HOSTILE_ATTEMPTS)) {
        const outcome = attempted.get(name);
        expect(outcome?.refused !== undefined, `a hostile game cannot ${name}: ${outcome?.refused ?? `it got ${outcome?.got ?? "no answer at all"}`}`);
    }
    expect(JSON.stringify((await editor.projects()).filter(({copiedExample}) => copiedExample !== HOSTILE)) === savedBefore, "the other saved projects are as they were");
    await editor.open(FIRST_GAME, "pixels");
    expect((await editor.fileText(SCORE_SCRIPT)).includes("`Precious: "), "and so are their files");
    expect(asked.length === 0, `no request of a hostile game reaches the site outside the editor's folder or another site${asked.length === 0 ? "" : `: ${asked.join(", ")}`}`);
}

function statusAsWritten(port: number, path: string): Promise<number> {
    return new Promise((answered, fail) => {
        const socket = connect(port, LOOPBACK, () => socket.write(`GET ${path} HTTP/1.1\r\nHost: localhost:${port}\r\nConnection: close\r\n\r\n`));
        socket.once("data", (bytes: Buffer) => {
            answered(Number(bytes.toString().split(" ")[1]));
            socket.destroy();
        });
        socket.once("error", fail);
    });
}

async function checkWebsiteHasNoProjects(siteFolder: string): Promise<void> {
    const site = await ServedSite.start(siteFolder), address = `http://localhost:${site.port}`;
    try {
        for (const route of PROJECT_ADDRESSES) {
            for (const method of ["GET", "POST", "PUT", "DELETE"]) {
                const {status} = await fetch(`${address}${PROJECT_API_PREFIX}${route}`, {method, ...method === "GET" ? {} : {body: "{}"}});
                expect(status === HTTP_NOT_FOUND, `the website answers ${method} ${PROJECT_API_PREFIX}${route} with ${status}`);
            }
        }
        const page = await fetch(`${address}/app/`), elsewhere = await fetch(`${address}/`);
        expect(page.headers.get("Content-Security-Policy")?.includes(`connect-src https://localhost:${site.port}/app/ http://localhost:${site.port}/app/;`) === true, "the website limits what the editor's folder can reach");
        expect(!elsewhere.headers.has("Content-Security-Policy"), "the rest of the website keeps its headers");
        for (const path of ["/%61pp/", "//app/", "/app//", "/APP/", "/app%2f", "/app%2f../online/marble/scores", "/app/..%5conline/marble/scores"]) {
            const status = await statusAsWritten(site.port, path);
            expect([HTTP_FOUND, HTTP_NOT_FOUND].includes(status), `the website does not serve ${path} itself: ${status}`);
        }
    } finally {
        await site.stop("SIGTERM");
    }
}

interface CheckedSites {
    readonly siteFolder: string;
    readonly sites: RecordedSites;
    readonly plainSites: RecordedSites;
    readonly hostile: string;
}

async function checkBrowser(installed: InstalledBrowser, {siteFolder, sites, plainSites, hostile}: CheckedSites): Promise<void> {
    log(`== ${installed.name}`);
    await usingBrowser(installed, async browser => {
        await browser.runBeforePages(COUNT_SOUNDS);
        const editor = new EditorPage(browser, sites.site);
        await browser.open(`${sites.site}/app/?backend=pixels`);
        await sleep(LATE_REQUESTS_MS * 2);
        await keepPicture(browser, "first-visit");
        const kept: KeptProjectsPlace = {browser, editor, sites, workFolder: join(siteFolder, `work-${installed.name}`), picture: keepPicture};
        mkdirSync(kept.workFolder);
        const checks: readonly (() => Promise<unknown>)[] = [
            () => checkMarble(browser, editor),
            () => checkFirstGame(browser, editor),
            () => checkBlueprintGame(browser, editor),
            () => checkPainting(browser, editor),
            () => checkCodePanel(kept),
            () => checkWorkIsKept(kept),
            () => checkTwoTabs(kept),
            () => checkZips(kept),
            () => checkFullStorage(kept),
            () => checkACrashBreaksNothing(installed, sites),
            () => checkStrangersCodeWaits(kept, join(ROOT, TEST_EXAMPLES[HOSTILE])),
            () => checkHostileProject(browser, editor, sites, hostile),
            () => checkNothingStrangeRunsWithoutPolicy({...kept, sites: plainSites, editor: new EditorPage(browser, plainSites.site, NO_GAMES_WARNING_HEIGHT)}, join(ROOT, TEST_EXAMPLES[HOSTILE])),
        ];
        for (const check of checks) await check().catch(error => expect(false, `${installed.name}: ${errorText(error)}`));
    });
}

async function installedBrowsers(): Promise<readonly InstalledBrowser[]> {
    const chromium = installedChromiumOrNone(), others = await installedPlaywrightBrowsers(), chosen = process.env[CHOSEN_BROWSERS_VARIABLE]?.split(",");
    return [...chromium === undefined ? [] : [chromium], ...others].filter(({name}) => chosen === undefined || chosen.includes(name));
}

async function checkTheEditorAlone(): Promise<void> {
    const server = Bun.spawn([bunExecutable(), join(ROOT, "src", "toolchain", "cli.ts"), "serve", "--prod", "--only-editor", "--no-build", "--port", String(EDITOR_PORT), "--public-address", PUBLIC_ADDRESS], {cwd: ROOT, stdout: "ignore", stderr: "ignore"});
    try {
        const address = `http://${LOOPBACK}:${EDITOR_PORT}`, statusOf = async (path: string): Promise<number> => (await fetch(address + path)).status;
        const isUp = await waitUntil(() => fetch(`${address}/app/`).then(({ok}) => ok, () => false), SERVER_START_MS);
        expect(isUp, "the editor is served at an address of its own");
        const page = await fetch(`${address}/`, {headers: {Referer: "https://games.example/", "X-Forwarded-Host": "elsewhere.example"}});
        expect(page.ok && new URL(page.url).pathname === "/app/", "its first address leads to the editor, also from a link on another site");
        expect(page.headers.get("Content-Security-Policy")?.includes(`connect-src ${PUBLIC_ADDRESS}/app/;`) === true, "its policy names the configured address and no forwarded one");
        for (const path of ["/marble/", "/index.html", "/_headers", "/online/marble/scores", "/online/marble/matches", "/%6darble/"]) expect(await statusOf(path) === HTTP_NOT_FOUND, `it has no ${path}`);
    } finally {
        server.kill();
        await server.exited;
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    const browsers = await installedBrowsers();
    if (browsers.length === 0) {
        skipFile("no browser is installed; JSENGINE_CHROMIUM can name a Chromium, and JSENGINE_PLAYWRIGHT a folder with playwright-core for Firefox and WebKit");
        return;
    }
    const editorFolder = await builtEditorFolder();
    await inTemporaryFolder("jsengine-editor-site-", async siteFolder => {
        const copied = join(siteFolder, projectSlug(editorAppFolder()));
        cpSync(editorFolder, copied, {recursive: true});
        await checkWebsiteHasNoProjects(siteFolder);
        await checkTheEditorAlone();
        const sites = new RecordedSites(siteFolder), plainSites = new RecordedSites(siteFolder, SentPolicy.None), hostile = hostileScript(sites.site, sites.otherSite);
        addTestExamples(copied, hostile);
        try {
            for (const browser of browsers) await checkBrowser(browser, {siteFolder, sites, plainSites, hostile});
        } finally {
            for (const each of [sites, plainSites]) each.stop();
        }
    });
    finishTest("editor without a project server");
}

void main();
