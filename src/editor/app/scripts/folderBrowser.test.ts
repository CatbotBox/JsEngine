import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import {LaunchParameters} from "@jsengine/engine/project";
import {UI_LIST_SYSTEMS, UiListRow, UiText, UiTextField} from "@jsengine/engine/ui";
import {NO_FOLDER_SOURCE} from "../../model/folderPicking";
import type {FolderSource} from "../../model/folderPicking";
import type {ProjectOpener} from "../../model/projectStart";
import type {BrowseResult} from "../../project/projectServerApi";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppFolderBrowserSystem} from "./folderBrowser";
import {EditorAppFolderRowFillSystem} from "./folderRowFill";
import {EditorAppNewProjectSystem} from "./newProject";
import {EditorAppStartScreenSystem} from "./startScreen";

const HOME = "/home/ann";
const ROOT = "/";
const FOLDERS: Readonly<Record<string, readonly string[]>> = {[ROOT]: ["home"], [HOME]: ["games", "notes"], [`${HOME}/games`]: ["marble"], [`${HOME}/games/marble`]: []};
const START_SCREEN_ONLY = 1;
const OVER_THE_START_SCREEN = 2;
const NOT_A_PROJECT = "not a project";

function listed(path: string = HOME): Promise<BrowseResult> {
    const names = FOLDERS[path];
    if (names === undefined) return Promise.reject(new Error(`${path} is not a folder`));
    const parent = path === ROOT ? null : path.slice(0, path.lastIndexOf("/")) || ROOT;
    return Promise.resolve({path, parent, directories: names.map(name => ({name, path: `${path}/${name}`})), roots: [{name: "Home", path: HOME}, {name: ROOT, path: ROOT}]});
}

describe("EditorAppFolderBrowserSystem (Browse on the start screen)", () => {
    let app: DialogTestWorld;
    let opened: string[];
    let source: FolderSource;

    function shownFolders(): string[] {
        const rows: string[] = [];
        new EntityQuery(app.world, [UiListRow, UiText]).stream({read: {row: UiListRow, text: UiText}}).forEach(({row, text}) => void (rows[row.index] = text.text));
        return rows;
    }

    function text(name: string): string {
        return app.component(app.named(name), UiText).text;
    }

    async function click(name: string): Promise<void> {
        await app.click(app.named(name));
        await app.settle();
    }

    async function press(...keys: readonly Key[]): Promise<void> {
        for (const key of keys) await app.press(key);
        await app.settle();
    }

    beforeEach(async () => {
        opened = [];
        source = {systemDialogOrNone: undefined, listingOrNone: listed};
        app = new DialogTestWorld(new MemoryPlatform(), [...UI_LIST_SYSTEMS, EditorAppStartScreenSystem, EditorAppNewProjectSystem, EditorAppFolderBrowserSystem, EditorAppFolderRowFillSystem]);
        app.world.resources.insert(LaunchParameters.fromQuery(""));
        const opener: ProjectOpener = {
            open: path => {
                opened.push(path);
                return Promise.resolve({kind: "failed", problem: NOT_A_PROJECT});
            },
            folders: () => Promise.resolve(source),
        };
        app.project.opener = opener;
        await app.settle();
    });

    afterEach(() => app.dispose());

    test("Browse lists the home folder; Enter goes into a folder and Choose opens the shown one", async () => {
        await click("startScreen.browse");
        expect([app.modalCount, text("folderBrowser.path"), shownFolders()]).toEqual([OVER_THE_START_SCREEN, HOME, ["..", "games/", "notes/"]]);
        await press(Key.Down, Key.Down, Key.Enter);
        expect([text("folderBrowser.path"), shownFolders()]).toEqual([`${HOME}/games`, ["..", "marble/"]]);
        await click("folderBrowser.choose");
        expect([opened, app.modalCount]).toEqual([[`${HOME}/games`], START_SCREEN_ONLY]);
    });

    test("a selected folder is the one Choose opens, and a place's button goes there", async () => {
        await click("startScreen.browse");
        await click("folderBrowser.place1");
        expect([text("folderBrowser.path"), shownFolders()]).toEqual([ROOT, ["home/"]]);
        await click("folderBrowser.place0");
        await app.focus(app.named("folderBrowser.list"));
        await press(Key.Down, Key.Down);
        expect(text("folderBrowser.path")).toBe(`${HOME}/games`);
        await click("folderBrowser.choose");
        expect(opened).toEqual([`${HOME}/games`]);
    });

    test("Escape and Cancel close the list and open nothing", async () => {
        await click("startScreen.browse");
        await press(Key.Escape);
        expect(app.modalCount).toBe(START_SCREEN_ONLY);
        await click("startScreen.browse");
        await click("folderBrowser.cancel");
        expect([opened, app.modalCount]).toEqual([[], START_SCREEN_ONLY]);
    });

    test("for a new project the chosen folder fills the folder field", async () => {
        await click("startScreen.newProject");
        await click("newProject.browse");
        await click("folderBrowser.choose");
        expect([app.component(app.named("newProject.parentFolder"), UiTextField).text, opened, app.modalCount]).toEqual([HOME, [], OVER_THE_START_SCREEN]);
    });

    test("a system dialog's folder opens at once, and an editor with neither says to type the path", async () => {
        source = {systemDialogOrNone: () => Promise.resolve(`${HOME}/games/marble`), listingOrNone: undefined};
        await click("startScreen.browse");
        expect([opened, text("startScreen.problem")]).toEqual([[`${HOME}/games/marble`], NOT_A_PROJECT]);
        source = {systemDialogOrNone: undefined, listingOrNone: undefined};
        await click("startScreen.browse");
        expect([app.modalCount, text("startScreen.problem")]).toEqual([START_SCREEN_ONLY, NO_FOLDER_SOURCE]);
    });
});
