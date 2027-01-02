import {PROJECT_MANIFEST_FILE} from "../../../src/engine/project/projectManifest";
import type {LibraryProject} from "../../../src/editor/project/projectLibraryApi";
import {expect} from "../integrationReport";
import {sleep} from "../waiting";
import type {Chromium} from "./chromium";
import type {EditorPage} from "./editorPage";

export const FOLDER_GAME = "folder-game";
export const FOLDER_GAME_NAME = "Folder Game";

const DIALOG_MS = 1200;
const FIRST_EXAMPLE = "first-game";

export const OPFS_PICKER = `window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(window.pickedFolderName ?? "${FOLDER_GAME}");`;

export function renamedProject(files: Readonly<Record<string, Uint8Array>>, name: string): Record<string, Uint8Array> {
    const manifest = JSON.parse(new TextDecoder().decode(files[PROJECT_MANIFEST_FILE])) as Readonly<Record<string, unknown>>;
    return {...files, [PROJECT_MANIFEST_FILE]: new TextEncoder().encode(JSON.stringify({...manifest, name}, null, 2))};
}

export async function writeIntoBrowserStorage(browser: Chromium, folder: string, files: Readonly<Record<string, Uint8Array>>): Promise<void> {
    for (const [path, bytes] of Object.entries(files)) {
        await browser.evaluate(`(async () => {
            const names = ${JSON.stringify([folder, ...path.split("/")])}, last = names.pop();
            let place = await navigator.storage.getDirectory();
            for (const name of names) place = await place.getDirectoryHandle(name, {create: true});
            const writing = await (await place.getFileHandle(last, {create: true})).createWritable();
            await writing.write(Uint8Array.from(atob("${Buffer.from(bytes).toString("base64")}"), letter => letter.charCodeAt(0)));
            await writing.close();
        })()`);
    }
}

export async function startWithAProject(editor: EditorPage): Promise<void> {
    await editor.start();
    if ((await editor.projects()).length > 0) return;
    await editor.askLibrary("/example", {name: FIRST_EXAMPLE});
    await editor.start();
}

export async function pickedFolderProject(editor: EditorPage, id: string): Promise<LibraryProject | undefined> {
    await editor.clickOpenFolder();
    await editor.until(async () => (await editor.projects()).some(project => project.id === id));
    await sleep(DIALOG_MS);
    return (await editor.projects()).find(project => project.id === id);
}

export async function openFolderFromBrowserStorage(browser: Chromium, editor: EditorPage, files: Readonly<Record<string, Uint8Array>>): Promise<void> {
    await startWithAProject(editor);
    await writeIntoBrowserStorage(browser, FOLDER_GAME, renamedProject(files, FOLDER_GAME_NAME));
    const project = await pickedFolderProject(editor, FOLDER_GAME);
    expect(project?.inFolder !== undefined && !project.mayRun, "a picked folder is listed, and its code waits for the visitor");
}
