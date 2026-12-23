import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type {BrowseResult} from "../project/projectServerApi";
import {FolderPicking, NO_FOLDER_SOURCE, PARENT_FOLDER_LABEL} from "./folderPicking";
import type {FolderSource} from "./folderPicking";

const HOME = "/home/ann";
const GAMES = "/home/ann/games";
const FOLDERS: Readonly<Record<string, readonly string[]>> = {"/": ["home"], [HOME]: ["games", "notes"], [GAMES]: ["marble"]};
const ROOTS = [{name: "Home", path: HOME}, {name: "/", path: "/"}];
const TYPED_NOTHING = "";

function parentOf(path: string): string | null {
    return path === "/" ? null : path.slice(0, path.lastIndexOf("/")) || "/";
}

function listed(path: string = HOME): Promise<BrowseResult> {
    const names = FOLDERS[path];
    if (names === undefined) return Promise.reject(new Error(`${path} is not a folder`));
    return Promise.resolve({path, parent: parentOf(path), directories: names.map(name => ({name, path: `${path}/${name}`})), roots: ROOTS});
}

const LISTED: FolderSource = {systemDialogOrNone: undefined, listingOrNone: listed};

describe("FolderPicking (choosing a project folder)", () => {
    let picking: FolderPicking;
    let chosen: string[];

    function begin(source: FolderSource | undefined, startPath: string = TYPED_NOTHING): Promise<string | undefined> {
        return picking.begin(source, startPath, path => void chosen.push(path));
    }

    beforeEach(() => {
        picking = new FolderPicking();
        chosen = [];
    });

    test("the system's own dialog is used when there is one, and closing it chooses nothing", async () => {
        const answers = [GAMES, null];
        const source: FolderSource = {systemDialogOrNone: () => Promise.resolve(answers.shift() ?? null), listingOrNone: listed};
        await begin(source);
        await begin(source);
        expect([chosen, picking.listing]).toEqual([[GAMES], undefined]);
    });

    test("without one the folders are listed, from the typed folder or from home when that is not a folder", async () => {
        await begin(LISTED, GAMES);
        expect(picking.listing?.path).toBe(GAMES);
        await begin(LISTED, "/nowhere");
        expect([picking.listing?.path, picking.problem, picking.rows.map(row => row.label)]).toEqual([HOME, undefined, [PARENT_FOLDER_LABEL, "games/", "notes/"]]);
    });

    test("a selected folder is chosen, or the shown one when none is selected", async () => {
        await begin(LISTED);
        picking.choose(1);
        await begin(LISTED, GAMES);
        picking.choose(undefined);
        expect([chosen, picking.listing]).toEqual([[GAMES, GAMES], undefined]);
    });

    test("a folder that cannot be read keeps the shown one and says why; the top folder has no parent row", async () => {
        await begin(LISTED);
        await picking.go("/home/ann/notes");
        expect([picking.listing?.path, picking.problem]).toEqual([HOME, "/home/ann/notes is not a folder"]);
        await picking.go("/");
        expect([picking.rows.map(row => row.label), picking.problem]).toEqual([["home/"], undefined]);
    });

    test("an answer that arrives after the choice was cancelled is dropped", async () => {
        await begin(LISTED);
        const going = picking.go(GAMES);
        picking.cancel();
        await going;
        expect(picking.listing).toBeUndefined();
    });

    test("an editor without a project server says to type the path", async () => {
        expect([await begin(undefined), await begin({systemDialogOrNone: undefined, listingOrNone: undefined})]).toEqual([NO_FOLDER_SOURCE, NO_FOLDER_SOURCE]);
    });
});
