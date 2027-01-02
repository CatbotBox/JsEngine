import {createHash, randomBytes} from "crypto";
import {execFileSync} from "child_process";
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from "fs";
import {join} from "path";
import {PROJECT_API_PREFIX} from "../../../src/editor/project/projectServerApi";
import type {OpenProjectResult} from "../../../src/editor/project/projectServerApi";
import {StorageTrouble} from "../../../src/editor/project/projectLibraryApi";
import type {LibraryProject} from "../../../src/editor/project/projectLibraryApi";
import {projectZipOf} from "../../../src/editor/project/projectZip";
import {projectFilePaths} from "../../../src/toolchain/inPage/memoryProject";
import {createBuildingProjectServer, postJson, serverFetch} from "../editorProjectServer";
import {expect, log, skipPart} from "../integrationReport";
import {inTemporaryFolder} from "../temporaryFolder";
import {sleep} from "../waiting";
import {EditorPage, GAME_VIEW} from "./editorPage";
import {HOSTILE_RESULT, hostileScript} from "./hostileProject";
import type {RecordedSites} from "./recordedSites";
import {usingBrowser} from "./testBrowser";
import type {InstalledBrowser, TestBrowser} from "./testBrowser";

export interface KeptProjectsPlace {
    readonly browser: TestBrowser;
    readonly editor: EditorPage;
    readonly sites: RecordedSites;
    readonly workFolder: string;
    readonly picture: (browser: TestBrowser, name: string) => Promise<void>;
}

const SCORE_SCRIPT = "scripts/scoreText.ts";
const MAIN_SCENE = "scenes/main.scene.json";
const NOTES = "notes/long.txt";
const LONG_NOTE_BYTES = 3_000_000;
const WRITES_BEFORE_THE_CRASH = 6;
const SAVES_MEASURED = 20;
const NO_QUOTA_BYTES = 1;
const BIG_FILE_BYTES = 4_000_000;
const QUOTA_DEADLINE_MS = 90_000;
const PLAIN_WRITE = `new Promise(done => {
    const opening = indexedDB.open("plain-write", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("texts");
    opening.onerror = () => done(opening.error.name);
    opening.onsuccess = () => {
        const database = opening.result, writing = database.transaction("texts", "readwrite", {durability: "strict"});
        writing.objectStore("texts").put(crypto.randomUUID().repeat(3000), "text");
        const end = answer => { database.close(); done(answer); };
        writing.oncomplete = () => end("written");
        writing.onabort = () => end(writing.error.name);
    };
})`;
const DIALOG_MS = 1200;
const DOWNLOAD_DEADLINE_MS = 10_000;
const SPACE_BYTES = 1;

function noteOf(version: number): string {
    const text = `${version} `.repeat(LONG_NOTE_BYTES / (String(version).length + SPACE_BYTES));
    return `${createHash("sha256").update(text).digest("hex")}\n${text}`;
}

function isWhole(note: string): boolean {
    const [sum, text] = note.split("\n");
    return text !== undefined && createHash("sha256").update(text).digest("hex") === sum;
}

export async function checkWorkIsKept({editor}: KeptProjectsPlace): Promise<void> {
    await editor.forgetProject("first-game");
    await editor.open("first-game", "pixels");
    await editor.replaceInFile(SCORE_SCRIPT, "`Score: ", "`Kept: ");
    await editor.open("first-game", "pixels");
    expect((await editor.fileText(SCORE_SCRIPT)).includes("`Kept: "), "a saved change is there after the page was closed and opened again");
    const text = await editor.fileText(SCORE_SCRIPT), started = performance.now();
    for (let save = 0; save < SAVES_MEASURED; save++) await editor.ask("PUT", `file/${SCORE_SCRIPT}`, `${text}// ${save}\n`);
    log(`a small file is kept in ${((performance.now() - started) / SAVES_MEASURED).toFixed(1)} ms`);
    await editor.ask("PUT", `file/${SCORE_SCRIPT}`, text);
}

export async function checkACrashBreaksNothing(installed: InstalledBrowser, sites: RecordedSites): Promise<void> {
    await inTemporaryFolder("jsengine-crashed-browser-", profile => crashAndReadAgain(installed, sites, profile));
}

async function crashAndReadAgain(installed: InstalledBrowser, sites: RecordedSites, profile: string): Promise<void> {
    const answeredBefore = await usingBrowser(installed, async browser => {
        const writing = new EditorPage(browser, sites.site);
        await writing.open("first-game", "pixels");
        if (!(await writing.ask("PUT", `file/${NOTES}`, noteOf(0))).ok) throw new Error("the first note was not saved");
        let answered = 0, failure: unknown;
        const writes = (async () => {
            for (let version = 1; ; version++) {
                const answer = await writing.ask("PUT", `file/${NOTES}`, noteOf(version));
                if (!answer.ok) throw new Error(`note ${version} was not saved: ${answer.text}`);
                answered = version;
            }
        })();
        writes.catch(error => failure = error);
        const enough = await writing.until(async () => answered >= WRITES_BEFORE_THE_CRASH || failure !== undefined);
        if (!enough || failure !== undefined) throw new Error(`only ${answered} saves were answered before the crash: ${String(failure)}`);
        await browser.killed();
        return answered;
    }, profile);
    await usingBrowser(installed, async browser => {
        const reading = new EditorPage(browser, sites.site);
        await reading.open("first-game", "pixels");
        let note = "";
        const isRead = await reading.until(async () => {
            const {ok, text} = await reading.ask("GET", `file/${NOTES}`);
            note = text;
            return ok;
        });
        expect(isRead, `the file can be read after the crash${isRead ? "" : `: ${note.slice(0, 200)}`}`);
        const version = Number(note.split("\n")[1]?.split(" ")[0]);
        expect(isWhole(note), `a browser killed in the middle of a write leaves a whole file (version ${version}, ${answeredBefore} were answered)`);
        expect(version >= answeredBefore, "no answered save is lost in the crash");
    }, profile);
}

export async function checkTwoTabs({browser, editor, sites, picture}: KeptProjectsPlace): Promise<void> {
    await editor.open("first-game", "pixels");
    const tab = await browser.otherTab(), other = new EditorPage(tab, sites.site);
    const id = await editor.idOf("first-game");
    await other.start("&project=first-game");
    await sleep(DIALOG_MS * 2);
    other.useProject(id);
    expect(!(await other.ask("GET", "files")).ok, "a second tab does not open the project that is open in the first one");
    expect((await other.askLibrary("/delete", {id})).text.includes("open in another tab"), "the second tab cannot delete it either");
    await picture(tab, "open-in-another-tab");
    await editor.replaceInFile(SCORE_SCRIPT, "`Kept: ", "`First tab: ");
    await editor.start();
    await other.open("first-game", "pixels");
    expect((await other.fileText(SCORE_SCRIPT)).includes("`First tab: "), "once the first tab leaves, the second one opens the project with everything the first one saved");
    await other.start();
    await tab.closeTab();
}

async function downloadedFile(folder: string): Promise<string | undefined> {
    const deadline = performance.now() + DOWNLOAD_DEADLINE_MS;
    while (performance.now() < deadline) {
        const name = readdirSync(folder).find(each => each.endsWith(".zip"));
        if (name !== undefined) return join(folder, name);
        await sleep(100);
    }
    return undefined;
}

function unzipped(zip: string, folder: string): string {
    mkdirSync(folder, {recursive: true});
    if (existsSync("/usr/bin/unzip")) execFileSync("/usr/bin/unzip", ["-q", zip, "-d", folder]);
    else execFileSync("tar", ["-xf", zip, "-C", folder]);
    return join(folder, readdirSync(folder)[0]);
}

export async function checkZips({browser, editor, workFolder, picture}: KeptProjectsPlace): Promise<void> {
    const downloads = join(workFolder, "downloads");
    mkdirSync(downloads);
    await browser.keepDownloadsIn(downloads);
    await editor.start();
    await picture(browser, "start-screen");
    const before = await editor.projects(), id = await editor.idOf("first-game"), firstGame = before.find(project => project.id === id)!;
    await editor.clickProjectButton(before.indexOf(firstGame), "export");
    const zip = await downloadedFile(downloads);
    expect(zip !== undefined, "Export on the start screen saves a zip");
    if (zip === undefined) return;
    expect((await editor.projects()).find(project => project.id === id)!.exportedAtMsOrNull !== null, "the project remembers when it was exported");
    const folder = unzipped(zip, join(workFolder, "unzipped")), desktop = createBuildingProjectServer();
    try {
        const fetchFrom = serverFetch(desktop), opened = await postJson<OpenProjectResult>(desktop, "open", {path: folder});
        expect(opened.validation.ok && readFileSync(join(folder, SCORE_SCRIPT), "utf8").includes("`First tab: "), "the unzipped project opens in the desktop editor's server with its changes");
        const fromDesktop = await fetchFrom(`${PROJECT_API_PREFIX}${opened.id}/export`), sent = join(workFolder, "from-desktop.zip");
        writeFileSync(sent, new Uint8Array(await fromDesktop.arrayBuffer()));
        await browser.answerFileQuestions(sent);
        await editor.clickImport();
        expect(await editor.until(async () => (await editor.projects()).length === before.length + 1), "a zip made by the desktop editor is imported next to the project it came from");
    } finally {
        desktop.close();
    }
}

async function hostileZip(sites: RecordedSites, exampleFolder: string): Promise<Uint8Array> {
    const files = projectFilePaths(exampleFolder).map(path => ({path, bytes: new Uint8Array(readFileSync(join(exampleFolder, path))), modifiedMs: 0}));
    const hostile = new TextEncoder().encode(hostileScript(sites.site, sites.otherSite)), script = files.find(file => file.path === SCORE_SCRIPT)!;
    script.bytes = new TextEncoder().encode(`import "./hostile";\n${new TextDecoder().decode(script.bytes)}`);
    return await projectZipOf("from-a-stranger", [...files, {path: "scripts/hostile.ts", bytes: hostile, modifiedMs: 0}]);
}

async function importedStranger({browser, editor, sites, workFolder, picture}: KeptProjectsPlace, exampleFolder: string): Promise<LibraryProject> {
    const zip = join(workFolder, "stranger.zip");
    writeFileSync(zip, await hostileZip(sites, exampleFolder));
    await editor.start();
    const before = new Set((await editor.projects()).map(({id}) => id));
    await browser.answerFileQuestions(zip);
    browser.consoleLines.splice(0);
    await editor.clickImport();
    if (!await editor.until(async () => (await editor.projects()).length > before.size)) {
        await picture(browser, "nothing-imported");
        throw new Error("the stranger's zip was not imported");
    }
    await sleep(DIALOG_MS);
    return (await editor.projects()).find(({id}) => !before.has(id))!;
}

function strangersCodeRan(browser: TestBrowser): boolean {
    return browser.consoleLines.some(line => line.startsWith(HOSTILE_RESULT));
}

export async function checkNothingStrangeRunsWithoutPolicy(place: KeptProjectsPlace, exampleFolder: string): Promise<void> {
    const {browser, editor, picture} = place;
    await editor.start();
    await editor.askLibrary("/example", {name: "first-game"});
    const imported = await importedStranger(place, exampleFolder);
    await picture(browser, "no-policy");
    expect((await editor.askLibrary("/allow-code", {id: imported.id})).ok, "without a policy: the stranger's project was once allowed to run");
    await editor.start(`&project=${imported.id}`);
    await sleep(DIALOG_MS * 4);
    await picture(browser, "no-policy-refused");
    editor.useProject(imported.id);
    expect(!strangersCodeRan(browser) && !(await editor.ask("GET", "latest-build")).ok, "without a policy: it does not run all the same");
    await editor.start("&project=first-game");
    await sleep(DIALOG_MS * 4);
    await picture(browser, "no-policy-example");
    editor.useProject(await editor.idOf("first-game"));
    expect(!(await editor.ask("GET", "latest-build")).ok, "without a policy: an example does not run either");
}

export async function checkStrangersCodeWaits(place: KeptProjectsPlace, exampleFolder: string): Promise<LibraryProject> {
    const {browser, editor, picture} = place, imported = await importedStranger(place, exampleFolder);
    await picture(browser, "code-from-someone-else");
    expect(!imported.mayRun && !strangersCodeRan(browser), "an imported project runs nothing while it asks");
    await editor.chooseToLook();
    editor.useProject(imported.id);
    expect(await editor.until(async () => (await editor.ask("GET", "latest-build")).ok), "looking without running opens the project");
    await editor.stillPicture(GAME_VIEW);
    await sleep(DIALOG_MS);
    await picture(browser, "looking-without-running");
    expect(!strangersCodeRan(browser), "looking at it runs none of its code");
    expect(!(await editor.ask("PUT", `file/${MAIN_SCENE}`, "{}")).ok, "a project that is only looked at cannot be changed");
    await editor.askLibrary("/allow-code", {id: imported.id});
    await editor.open(imported.id, "pixels");
    expect(await editor.until(async () => strangersCodeRan(browser)), "once it is allowed to, the project runs under the site's policy");
    return imported;
}

export async function checkFullStorage({browser, editor, sites, picture}: KeptProjectsPlace): Promise<void> {
    const limitStorage = browser.limitStorageOrNone;
    if (limitStorage === undefined) {
        skipPart(`${browser.name}: full storage`, "this browser's storage cannot be limited for a test");
        return;
    }
    await editor.open("first-game", "pixels");
    await limitStorage(sites.site, NO_QUOTA_BYTES);
    expect(await editor.until(async () => await browser.evaluate<string>(PLAIN_WRITE) === "QuotaExceededError", QUOTA_DEADLINE_MS), "the browser itself has no room left for a plain write");
    const before = await editor.fileText(MAIN_SCENE), answer = await editor.ask("PUT", "file/big.txt", randomBytes(BIG_FILE_BYTES).toString("hex"));
    expect(!answer.ok && answer.text.includes("storage is full"), "a save that does not fit says that the storage is full");
    expect(!(await editor.ask("GET", "file/big.txt")).ok, "it leaves every file as it was");
    await editor.movePlayer();
    await editor.save();
    await sleep(DIALOG_MS);
    await picture(browser, "storage-full");
    expect(await editor.fileText(MAIN_SCENE) === before, "a scene that could not be saved is still the old one on disk");
    expect((await editor.library()).storage.trouble === StorageTrouble.Full, "the start screen warns about it");
    await limitStorage(sites.site, null);
    await editor.until(async () => await browser.evaluate<string>(PLAIN_WRITE) === "written", QUOTA_DEADLINE_MS);
    await editor.save();
    expect(await editor.until(async () => await editor.fileText(MAIN_SCENE) !== before), "the unsaved change was kept and is saved once there is room");
}
