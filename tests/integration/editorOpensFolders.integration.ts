import {appendFileSync, chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join, resolve} from "path";
import {errorText} from "../../src/engine/debugging/errorText";
import {projectFilePaths} from "../../src/toolchain/inPage/memoryProject";
import {projectSlug} from "../../src/toolchain/projectLayout";
import {editorAppFolder} from "../../src/toolchain/projectSites";
import {builtEditorFolder} from "../support/inPageEditor/builtEditorSite";
import {Chromium, installedChromiumOrNone} from "../support/inPageEditor/chromium";
import {EditorPage, GAME_VIEW} from "../support/inPageEditor/editorPage";
import {FOLDER_GAME, FOLDER_GAME_NAME, OPFS_PICKER, openFolderFromBrowserStorage, pickedFolderProject, renamedProject, startWithAProject, writeIntoBrowserStorage} from "../support/inPageEditor/openedFolders";
import {RecordedSites} from "../support/inPageEditor/recordedSites";
import {expect, finishTest, log, skippedWithoutProjectBuilds, skipPart} from "../support/integrationReport";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {sleep} from "../support/waiting";

interface FolderPlace {
    readonly browser: Chromium;
    readonly editor: EditorPage;
    readonly site: string;
}

const ROOT = resolve(__dirname, "..", "..");
const FIRST_GAME = "docs/examples/first-game", MARBLE = "demo/marble", MARBLE_ID = "marble";
const PICTURES_FOLDER = process.env.JSENGINE_PICTURES;
const MAIN_SCENE = "scenes/main.scene.json", SCORE_SCRIPT = "scripts/scoreText.ts", GENERATED_SYSTEMS = "generated/systems.ts";
const SETTLE_MS = 1500;
const SAVES_MEASURED = 20;
const TYPED_LETTERS = "12345678901234567890";
const TYPING_FIELD = {x: 1231, y: 170};
const DROP_AT = {x: 100, y: 100};
const CONTROL_PAGE = "control.html";
const CONFLICT_ESCAPE = {key: "Escape", code: "Escape", keyCode: 27};
const READ_ONLY_MODE = 0o444, RUNNABLE_MODE = 0o755, PERMISSION_BITS = 0o777;
const OPEN_DROPPED = `new Promise((done, fail) => { const open = indexedDB.open("dropped"); open.onupgradeneeded = () => open.result.createObjectStore("handles"); open.onsuccess = () => done(open.result); open.onerror = () => fail(open.error); })`;
const KEEP_DROPPED = `document.documentElement.style.height = "100vh"; ondragover = event => event.preventDefault(); ondrop = async event => {
    event.preventDefault();
    const handle = await event.dataTransfer.items[0].getAsFileSystemHandle(), database = await ${OPEN_DROPPED}, saving = database.transaction("handles", "readwrite");
    saving.objectStore("handles").put(handle, "folder");
    saving.oncomplete = () => { database.close(); window.droppedName = handle.name; };
};`;
const DROPPED_PICKER = `window.showDirectoryPicker = async mode => {
    const database = await ${OPEN_DROPPED};
    const handle = await new Promise(done => { const asked = database.transaction("handles").objectStore("handles").get("folder"); asked.onsuccess = () => done(asked.result); });
    database.close();
    if (await handle.requestPermission(mode) !== "granted") throw new DOMException("refused", "AbortError");
    return handle;
};`;
const ELECTRON_MAIN = `
const {app, BrowserWindow, session} = require("electron");
app.dock?.hide();
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((contents, permission, answer) => answer(permission === "fileSystem"));
    const window = new BrowserWindow({width: 1400, height: 763, useContentSize: true, show: false, webPreferences: {backgroundThrottling: false}});
    window.webContents.on("will-prevent-unload", event => event.preventDefault());
    window.loadURL("about:blank");
});`;

async function keepPicture(browser: Chromium, name: string): Promise<void> {
    if (PICTURES_FOLDER === undefined) return;
    mkdirSync(PICTURES_FOLDER, {recursive: true});
    writeFileSync(join(PICTURES_FOLDER, `${name}.png`), Buffer.from(await browser.picture(), "base64"));
}

function filesOf(project: string): Record<string, Uint8Array> {
    const folder = join(ROOT, project);
    return Object.fromEntries(projectFilePaths(folder).map(path => [path, new Uint8Array(readFileSync(join(folder, path)))]));
}

async function storedText(browser: Chromium, folder: string, path: string): Promise<string> {
    return await browser.evaluate<string>(`(async () => { const names = ${JSON.stringify([folder, ...path.split("/")])}, last = names.pop(); let place = await navigator.storage.getDirectory(); for (const name of names) place = await place.getDirectoryHandle(name); return await (await (await place.getFileHandle(last)).getFile()).text(); })()`);
}

async function typingMs(browser: Chromium, editor: EditorPage): Promise<number> {
    await editor.selectRow(1);
    await browser.click(TYPING_FIELD.x, TYPING_FIELD.y);
    const started = performance.now();
    for (const letter of TYPED_LETTERS) {
        await browser.call("Input.dispatchKeyEvent", {type: "keyDown", text: letter, key: letter});
        await browser.call("Input.dispatchKeyEvent", {type: "keyUp", key: letter});
        await browser.evaluate("new Promise(shown => requestAnimationFrame(() => requestAnimationFrame(shown)))");
    }
    const took = (performance.now() - started) / TYPED_LETTERS.length;
    await browser.press(CONFLICT_ESCAPE);
    return took;
}

async function measuredSaves(editor: EditorPage, path: string): Promise<number> {
    const text = await editor.fileText(path), started = performance.now();
    for (let save = 0; save < SAVES_MEASURED; save++) await editor.ask("PUT", `file/${path}`, `${text}\n// ${save}\n`);
    const took = (performance.now() - started) / SAVES_MEASURED;
    await editor.ask("PUT", `file/${path}`, text);
    return took;
}

async function checkInBrowserStorage({browser, editor}: FolderPlace): Promise<void> {
    await openFolderFromBrowserStorage(browser, editor, filesOf(FIRST_GAME));
    await keepPicture(browser, "folder-code-question");
    const before = await storedText(browser, FOLDER_GAME, MAIN_SCENE);
    await editor.chooseToLook();
    editor.useProject(FOLDER_GAME);
    expect(await editor.until(async () => (await editor.ask("GET", "latest-build")).ok), "browser storage: the folder can be looked at without running its code");
    expect((await storedText(browser, FOLDER_GAME, GENERATED_SYSTEMS).catch(() => "")) === "", "browser storage: looking writes nothing into the folder");
    await editor.askLibrary("/allow-code", {id: FOLDER_GAME});
    await editor.open(FOLDER_GAME, "pixels");
    await editor.movePlayer();
    await editor.save();
    expect(await editor.until(async () => await storedText(browser, FOLDER_GAME, MAIN_SCENE) !== before), "browser storage: Save changes the file in the folder");
    await editor.play();
    const shown = await editor.stillPicture(GAME_VIEW);
    await writeIntoBrowserStorage(browser, FOLDER_GAME, {[SCORE_SCRIPT]: new TextEncoder().encode((await storedText(browser, FOLDER_GAME, SCORE_SCRIPT)).replace("`Score: ", "`Changed outside: "))});
    log(`browser storage: this browser ${await browser.evaluate<boolean>("typeof FileSystemObserver !== 'undefined'") ? "has" : "has no"} folder observer`);
    if (!(await editor.fileText(SCORE_SCRIPT)).includes("Changed outside")) await browser.evaluate("void dispatchEvent(new Event('focus'))");
    expect(await editor.until(async () => (await editor.fileText(SCORE_SCRIPT)).includes("Changed outside")), "browser storage: a change made outside shows up");
    expect(shown.length > 0 && await editor.changesFrom(GAME_VIEW, shown), "browser storage: the running game follows it");
    await editor.start();
    await keepPicture(browser, "start-screen-with-folder");
}

async function checkMarbleTimes({browser, editor}: FolderPlace): Promise<void> {
    await editor.start();
    await writeIntoBrowserStorage(browser, "marble-folder", renamedProject(filesOf(MARBLE), "Marble Folder"));
    await browser.evaluate("void (window.pickedFolderName = 'marble-folder')");
    await pickedFolderProject(editor, "marble-folder");
    await editor.askLibrary("/allow-code", {id: "marble-folder"});
    log(`browser storage: Marble as a kept copy opened in ${Math.round(await editor.open(MARBLE_ID, "pixels"))} ms, typing ${(await typingMs(browser, editor)).toFixed(1)} ms a letter`);
    log(`browser storage: Marble in a folder opened in ${Math.round(await editor.open("marble-folder", "pixels"))} ms, again in ${Math.round(await editor.open("marble-folder", "pixels"))} ms, typing ${(await typingMs(browser, editor)).toFixed(1)} ms a letter`);
}

async function pressedOpen({editor}: FolderPlace, id: string): Promise<number> {
    await editor.start();
    const empty = await editor.stillPicture(GAME_VIEW), row = (await editor.projects()).findIndex(project => project.id === id), started = performance.now();
    editor.useProject(id);
    await editor.clickProjectButton(row, "open");
    expect(await editor.until(async () => (await editor.ask("GET", "latest-build")).ok), `disk: the remembered ${id} opens with one press`);
    await editor.changesFrom(GAME_VIEW, empty);
    await editor.stillPicture(GAME_VIEW);
    return performance.now() - started;
}

async function dropFolder({browser, site}: FolderPlace, folder: string): Promise<void> {
    await browser.open(`${site}/${CONTROL_PAGE}`);
    await sleep(SETTLE_MS);
    await browser.evaluate(`void (() => { ${KEEP_DROPPED} })()`);
    await browser.dropFolder(folder, DROP_AT.x, DROP_AT.y);
    await sleep(SETTLE_MS);
    expect(await browser.evaluate<string>("window.droppedName ?? ''") !== "", `the browser gets a handle of ${folder}`);
}

function projectOnDisk(parent: string, name: string, files: Readonly<Record<string, Uint8Array>>): string {
    const folder = join(parent, name);
    for (const [path, bytes] of Object.entries(files)) {
        mkdirSync(dirname(join(folder, path)), {recursive: true});
        writeFileSync(join(folder, path), bytes);
    }
    return realpathSync(folder);
}

async function checkOnDisk(place: FolderPlace, workFolder: string): Promise<void> {
    const {browser, editor} = place, folder = projectOnDisk(workFolder, "real folder", renamedProject(filesOf(FIRST_GAME), FOLDER_GAME_NAME)), outside = join(workFolder, "outside");
    const at = (path: string) => join(folder, path), text = (path: string) => readFileSync(at(path), "utf8");
    mkdirSync(outside);
    writeFileSync(join(outside, "secret.txt"), "secret");
    for (const path of [".git/config", "node_modules/thing/index.js"]) {
        mkdirSync(dirname(at(path)), {recursive: true});
        writeFileSync(at(path), "left alone");
    }
    symlinkSync(outside, at("scripts/linked"));
    symlinkSync(join(outside, "secret.txt"), at("linked.txt"));
    chmodSync(at(SCORE_SCRIPT), RUNNABLE_MODE);
    await dropFolder(place, folder);
    await startWithAProject(editor);
    const project = await pickedFolderProject(editor, FOLDER_GAME);
    expect(project?.inFolder?.name === "real folder" && !existsSync(at("generated")), "disk: a real folder is listed and nothing is written before the visitor agrees");
    await keepPicture(browser, "disk-folder-question");
    await editor.askLibrary("/allow-code", {id: FOLDER_GAME});
    log(`disk: first game opened in ${Math.round(await pressedOpen(place, FOLDER_GAME))} ms`);
    expect(existsSync(at(GENERATED_SYSTEMS)), "disk: generated files are written as the desktop editor does");
    const listed = (JSON.parse((await editor.ask("GET", "files")).text) as readonly {readonly path: string}[]).flatMap(({path}) => path.split("/"));
    expect(listed.includes(".gitignore") && ["linked", "linked.txt", ".git", "node_modules"].every(name => !listed.includes(name)), "disk: links, .git and node_modules are not shown");

    const scene = text(MAIN_SCENE);
    await editor.movePlayer();
    await editor.save();
    expect(await editor.until(async () => text(MAIN_SCENE) !== scene), "disk: Save changes the file on the disk");
    expect((statSync(at(SCORE_SCRIPT)).mode & PERMISSION_BITS) === RUNNABLE_MODE, "disk: a file keeps its rights");

    await editor.play();
    const shown = await editor.stillPicture(GAME_VIEW), changedAt = performance.now();
    writeFileSync(at(SCORE_SCRIPT), text(SCORE_SCRIPT).replace("`Score: ", "`Other editor: "));
    expect(await editor.changesFrom(GAME_VIEW, shown), `disk: a change by another program reaches the running game by itself, ${Math.round(performance.now() - changedAt)} ms later`);
    await editor.stop();
    await editor.stillPicture(GAME_VIEW);

    await editor.selectRow(1);
    await editor.typeInto(TYPING_FIELD.x, TYPING_FIELD.y, "3");
    const theirs = `${text(MAIN_SCENE)} `;
    writeFileSync(at(MAIN_SCENE), theirs);
    await editor.save();
    await sleep(SETTLE_MS);
    await keepPicture(browser, "disk-conflict");
    expect(text(MAIN_SCENE) === theirs, "disk: a scene that both sides changed is not overwritten");
    await browser.press(CONFLICT_ESCAPE);

    chmodSync(at(SCORE_SCRIPT), READ_ONLY_MODE);
    const refused = await editor.ask("PUT", `file/${SCORE_SCRIPT}`, "mine");
    expect(!refused.ok && refused.text.includes("read-only") && text(SCORE_SCRIPT).includes("Other editor"), "disk: a read-only file is not replaced, and the answer says why");
    chmodSync(at(SCORE_SCRIPT), RUNNABLE_MODE);
    expect(!(await editor.ask("PUT", "file/.git/hooks/post-commit", "x")).ok && !(await editor.ask("PUT", "file/linked.txt", "x")).ok && !(await editor.ask("PUT", "file/scripts/linked/new.txt", "x")).ok, "disk: nothing is written into .git or through a link");
    const scriptsBefore = readdirSync(at("scripts")).sort().join(), scriptBefore = text(SCORE_SCRIPT), kept = await editor.ask("DELETE", "file/scripts");
    expect(readdirSync(at("scripts")).sort().join() === scriptsBefore && text(SCORE_SCRIPT) === scriptBefore, "disk: a folder that cannot be removed whole keeps all its files");
    expect(!kept.ok && lstatSync(at("scripts/linked")).isSymbolicLink() && readdirSync(outside).join() === "secret.txt" && readFileSync(join(outside, "secret.txt"), "utf8") === "secret", "disk: removing a folder leaves a link in it and what it leads to");
    expect(text(".git/config") === "left alone" && text("node_modules/thing/index.js") === "left alone", "disk: .git and node_modules are as they were");
    expect(!readdirSync(folder, {recursive: true}).some(name => String(name).endsWith(".crswap")), "disk: no unfinished writes are left");

    renameSync(folder, `${folder} moved`);
    await sleep(SETTLE_MS);
    const gone = await editor.ask("PUT", `file/${MAIN_SCENE}`, "{}");
    expect(!gone.ok && gone.text.includes("not there any more") && !existsSync(folder), "disk: a save into a folder that was moved away says so and makes no new folder");
    await editor.start();
    await editor.clickProjectButton((await editor.projects()).findIndex(({id}) => id === FOLDER_GAME), "open");
    await sleep(SETTLE_MS);
    await keepPicture(browser, "disk-folder-gone");
    renameSync(`${folder} moved`, folder);
    await pressedOpen(place, FOLDER_GAME);
    await keepPicture(browser, "disk-folder-open");
}

async function checkMarbleOnDisk(place: FolderPlace, workFolder: string): Promise<void> {
    const {browser, editor} = place, folder = projectOnDisk(workFolder, "marble", renamedProject(filesOf(MARBLE), "Marble Folder"));
    await dropFolder(place, folder);
    await startWithAProject(editor);
    const pickedAt = performance.now();
    const project = await pickedFolderProject(editor, "marble-folder");
    await keepPicture(browser, "marble-picked");
    expect(project !== undefined, "disk: a second folder is listed next to the first");
    log(`disk: Marble was picked and listed in ${Math.round(performance.now() - pickedAt)} ms`);
    await editor.askLibrary("/allow-code", {id: "marble-folder"});
    log(`disk: Marble as a kept copy opened in ${Math.round(await editor.open(MARBLE_ID, "pixels"))} ms, typing ${(await typingMs(browser, editor)).toFixed(1)} ms a letter`);
    log(`disk: Marble in a folder opened in ${Math.round(await pressedOpen(place, "marble-folder"))} ms, again in ${Math.round(await pressedOpen(place, "marble-folder"))} ms, typing ${(await typingMs(browser, editor)).toFixed(1)} ms a letter`);
    const script = projectFilePaths(folder).find(path => path.endsWith(".ts"))!;
    log(`disk: a script of Marble is saved in ${(await measuredSaves(editor, script)).toFixed(1)} ms`);
    const started = performance.now();
    await editor.ask("GET", "export");
    log(`disk: looking at all of Marble and zipping it takes ${Math.round(performance.now() - started)} ms`);
    appendFileSync(join(folder, script), "\n");
    expect(await editor.until(async () => (await editor.fileText(script)) === readFileSync(join(folder, script), "utf8")), "disk: a change in Marble shows up");
    await keepPicture(browser, "marble-folder");
}

function electronOrNone(): string | undefined {
    try {
        const path = require("electron") as string;
        return existsSync(path) ? path : undefined;
    } catch {
        return undefined;
    }
}

async function withBrowser(sites: RecordedSites, start: () => Promise<Chromium>, picker: string, checks: readonly ((place: FolderPlace) => Promise<void>)[]): Promise<void> {
    const browser = await start();
    try {
        await browser.call("Page.addScriptToEvaluateOnNewDocument", {source: picker});
        const place: FolderPlace = {browser, editor: new EditorPage(browser, sites.site), site: sites.site};
        for (const check of checks) await check(place).catch(error => expect(false, errorText(error)));
    } finally {
        await browser.close();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    const editorFolder = await builtEditorFolder(), executable = installedChromiumOrNone(), electron = electronOrNone();
    await inTemporaryFolder("jsengine-editor-folders-", async siteFolder => {
        cpSync(editorFolder, join(siteFolder, projectSlug(editorAppFolder())), {recursive: true});
        const sites = new RecordedSites(siteFolder), workFolder = mkdtempSync(join(tmpdir(), "jsengine-opened-folders-"));
        try {
            if (executable === undefined) skipPart("folders in the browser's storage", "no Chromium browser is installed; JSENGINE_CHROMIUM can name one");
            else await withBrowser(sites, () => Chromium.start(executable), OPFS_PICKER, [checkInBrowserStorage, checkMarbleTimes]);
            if (electron === undefined) skipPart("folders on the disk", "Electron is not installed");
            else {
                const app = join(workFolder, "app");
                mkdirSync(app);
                writeFileSync(join(app, "package.json"), JSON.stringify({name: "folders", main: "main.js"}));
                writeFileSync(join(app, "main.js"), ELECTRON_MAIN);
                await withBrowser(sites, () => Chromium.start(electron, join(workFolder, "profile"), [app]), DROPPED_PICKER, [place => checkOnDisk(place, workFolder), place => checkMarbleOnDisk(place, workFolder)]);
            }
        } finally {
            sites.stop();
            rmSync(workFolder, {recursive: true, force: true});
        }
    });
    finishTest("editor opens folders");
}

void main();
