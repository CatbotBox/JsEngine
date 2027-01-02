import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {LaunchParameters} from "@jsengine/engine/project";
import {UiText, UiTextField} from "@jsengine/engine/ui";
import {NEW_PROJECT_NAME_NEEDED, NEW_PROJECT_TITLE, NO_PROJECT_CREATION} from "../../model/newProjectForm";
import type {NewProjectRequest} from "../../model/newProjectForm";
import {ProjectLibraryModel} from "../../model/projectLibraryModel";
import {FORGET_FOLDER_TEXT, folderRefused, folderStays, KEPT_HERE_ONLY, OPEN_FOLDER_TEXT, STORAGE_FULL_NOW} from "../../model/projectLibraryTexts";
import {NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import type {ProjectOpener, ProjectOpening, ProjectServerProbe} from "../../model/projectStart";
import {editorKeyValueStorage, readRecentProjects, rememberRecentProject} from "../../model/recentProjects";
import {ProjectOrigin, StorageTrouble} from "../../project/projectLibraryApi";
import type {LibraryProject} from "../../project/projectLibraryApi";
import type {ProjectLibraryClient} from "../../project/projectLibraryClient";
import {NESTED_PROJECT_NEEDED} from "../../project/ownerRights";
import {DialogTestWorld} from "./dialogTestWorld";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppNewProjectSystem} from "./newProject";
import {creatingText} from "./newProjectState";
import {EditorAppStartScreenSystem} from "./startScreen";
import {NO_RECENT_PROJECTS_TEXT, OPEN_FOLDER_HEADING, PAIRING_HEADING, START_SCREEN_TITLE} from "./startScreenModal";
import {BEST_ON_COMPUTER_TEXT, NO_PROJECTS_TEXT} from "./startScreenLibrary";
import {openingText} from "./startScreenState";

const NOT_A_PROJECT = "/repo/notes is not a JsEngine project: no jsengine.project.json";
const SHARED_ORIGIN = "http://192.168.1.20:8090";
const PAIR_FIRST = "This project server is shared from another machine: type the pairing code";
const TYPED_CODE = "ABCD-EFGH-JKMN";
const NOT_EMPTY = "~/games/space-race is not empty (it holds notes.txt); a new project needs an empty folder: pick an empty folder or a new folder name";
const TEMPLATE_3D_INDEX = 2;

class AnsweringOpener implements ProjectOpener {
    public readonly asked: string[] = [];
    public readonly codes: (string | undefined)[] = [];
    public readonly created: {readonly projectFolder: string, readonly request: NewProjectRequest}[] = [];
    public shared = false;
    public refusal: string | undefined;
    public library: ProjectLibraryModel | undefined;
    private _answer: ((opening: ProjectOpening) => void) | undefined;

    public open(projectPath: string, pairingCodeOrNone?: string): Promise<ProjectOpening> {
        this.asked.push(projectPath);
        this.codes.push(pairingCodeOrNone);
        return new Promise(resolve => this._answer = resolve);
    }

    public create(projectFolder: string, request: NewProjectRequest): Promise<ProjectOpening> {
        this.created.push({projectFolder, request});
        return new Promise(resolve => this._answer = resolve);
    }

    public probe(): Promise<ProjectServerProbe> {
        if (this.library !== undefined) return Promise.resolve({kind: "inPage", library: this.library});
        if (this.refusal !== undefined) return Promise.resolve({kind: "refused", problem: this.refusal});
        return Promise.resolve(this.shared ? {kind: "shared", label: SHARED_ORIGIN} : {kind: "local"});
    }

    public answer(opening: ProjectOpening): void {
        this._answer?.(opening);
    }
}

function storedProject(id: string, name: string): LibraryProject {
    return {id, name, createdAtMs: 0, changedAtMs: 0, exportedAtMsOrNull: null, origin: ProjectOrigin.Own, mayRun: true};
}

function folderProject(folderId: number): LibraryProject {
    return {...storedProject("race", "Space Race"), origin: ProjectOrigin.SomebodyElse, inFolder: {id: folderId, name: "race-folder"}};
}

class FakeFolders {
    public picked: {readonly id: number, readonly name: string} | undefined = {id: 7, name: "race-folder"};
    public allows = true;

    public constructor(private readonly done: string[]) {
    }

    public async offered(): Promise<boolean> {
        return true;
    }

    public async pick() {
        this.done.push("pick folder");
        return this.picked;
    }

    public async allow(folderId: number): Promise<boolean> {
        this.done.push(`ask for ${folderId}`);
        return this.allows;
    }
}

class FakeLibrary {
    public readonly offered = true;
    public readonly done: string[] = [];
    public readonly projects: LibraryProject[];
    public trouble: StorageTrouble = StorageTrouble.None;
    public failure: string | undefined;

    public constructor(...projects: LibraryProject[]) {
        this.projects = projects;
    }

    public async library() {
        return {projects: [...this.projects], storage: {trouble: this.trouble, keptByBrowser: false, usedBytes: 0, offeredBytes: 0}};
    }

    public async copyExample(name: string): Promise<LibraryProject> {
        return this.added(`copy example ${name}`, storedProject(name, name));
    }

    public async import(zip: Uint8Array): Promise<LibraryProject> {
        return this.added(`import ${zip.length}`, storedProject("imported", "Imported"));
    }

    public async delete(id: string): Promise<void> {
        this.done.push(`delete ${id}`);
        this.projects.splice(this.projects.findIndex(project => project.id === id), 1);
    }

    public async zipOf(id: string): Promise<Uint8Array> {
        this.done.push(`zip ${id}`);
        if (this.failure !== undefined) throw new Error(this.failure);
        return new Uint8Array(1);
    }

    public async pick(endings: readonly string[]) {
        this.done.push(`pick ${endings.join()}`);
        return {name: "game.zip", bytes: new Uint8Array(3)};
    }

    public async save(name: string): Promise<void> {
        this.done.push(`save ${name}`);
    }

    public async keepStorage(): Promise<boolean> {
        this.done.push("keep storage");
        return false;
    }

    public async openFolder(folderId: number): Promise<LibraryProject> {
        return this.added(`open folder ${folderId}`, folderProject(folderId));
    }

    private added(done: string, project: LibraryProject): LibraryProject {
        this.done.push(done);
        this.projects.push(project);
        return project;
    }
}

describe("EditorAppStartScreenSystem (the editor app without --project)", () => {
    let app: DialogTestWorld;
    let opener: AnsweringOpener;

    function start(query: string): DialogTestWorld {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppStartScreenSystem, EditorAppNewProjectSystem]);
        app.world.resources.insert(LaunchParameters.fromQuery(query));
        app.project.opener = opener;
        return app;
    }

    function text(name: string): string {
        return app.component(app.named(`startScreen.${name}`), UiText).text;
    }

    function formText(name: string): string {
        return app.component(app.named(`newProject.${name}`), UiText).text;
    }

    function retype(name: string, typed: string): void {
        app.component(app.named(`newProject.${name}`), UiTextField).text = typed;
    }

    async function openNewProjectForm(): Promise<void> {
        await app.settle();
        await app.click(app.named("startScreen.newProject"));
        await app.settle();
    }

    beforeEach(() => {
        opener = new AnsweringOpener();
    });

    afterEach(() => app.dispose());

    test("lists the recent projects, and opening one closes the screen and moves it to the top", async () => {
        start("");
        const storage = editorKeyValueStorage(editorAppStorageOf(app.world));
        rememberRecentProject(storage, "/repo/demo/2d", "2D", 1);
        rememberRecentProject(storage, "/repo/demo/3d", "3D", 2);
        await app.settle();
        expect([app.shownTexts().includes(START_SCREEN_TITLE), app.shownTexts().includes(NO_RECENT_PROJECTS_TEXT)]).toEqual([true, false]);
        expect([text("recent0Open"), text("recent0Path"), text("recent1Open")]).toEqual(["3D", "/repo/demo/3d", "2D"]);
        expect(app.world.entityManager.isEnabled(app.named("startScreen.recent2"))).toBe(false);
        await app.click(app.named("startScreen.recent1Open"));
        expect([opener.asked, app.shownTexts().includes(openingText("/repo/demo/2d"))]).toEqual([["/repo/demo/2d"], true]);
        opener.answer({kind: "opened", path: "/repo/demo/2d", name: "2D"});
        await app.settle();
        expect([app.modalCount, readRecentProjects(storage).map(project => project.name)]).toEqual([0, ["2D", "3D"]]);
    });

    test("forgetting a recent project takes it off the list and out of the storage", async () => {
        start("");
        const storage = editorKeyValueStorage(editorAppStorageOf(app.world));
        rememberRecentProject(storage, "/repo/demo/2d", "2D", 1);
        rememberRecentProject(storage, "/repo/demo/3d", "3D", 2);
        await app.settle();
        await app.click(app.named("startScreen.recent0Forget"));
        await app.settle();
        expect([text("recent0Open"), app.world.entityManager.isEnabled(app.named("startScreen.recent1")), readRecentProjects(storage).map(project => project.name)]).toEqual(["2D", false, ["2D"]]);
    });

    function useLibrary(kept: FakeLibrary, onPhone: boolean = false, folders?: FakeFolders): void {
        const {prompts} = app.project;
        opener.library = new ProjectLibraryModel({client: kept as unknown as ProjectLibraryClient, examples: [{name: "first-game", title: "First game", description: "collect coins"}], onPhone, files: kept, folders, prompts});
    }

    test("on a website it lists the visitor's projects and says where they are kept", async () => {
        start("");
        useLibrary(new FakeLibrary(storedProject("space", "Space Race"), {...storedProject("sent", "Sent"), origin: ProjectOrigin.SomebodyElse}));
        await app.settle();
        const texts = app.shownTexts();
        expect([text("project0Open"), text("project1Open"), texts.includes(NO_PROJECTS_TEXT), texts.includes(OPEN_FOLDER_HEADING), texts.includes(BEST_ON_COMPUTER_TEXT)]).toEqual(["Space Race", "Sent", false, false, false]);
        expect([text("storageNote").startsWith(KEPT_HERE_ONLY), text("project0State").endsWith("never exported"), text("project1State").endsWith("never exported, imported")]).toEqual([true, true, true]);
        await app.click(app.named("startScreen.project0Open"));
        opener.answer({kind: "opened", path: "space", name: "Space Race", isInLibrary: true});
        await app.settle();
        expect([opener.asked, app.modalCount, readRecentProjects(editorKeyValueStorage(editorAppStorageOf(app.world)))]).toEqual([["space"], 0, []]);
    });

    function isShown(name: string): boolean {
        return app.world.entityManager.isEnabled(app.named(`startScreen.${name}`));
    }

    test("a folder is offered only where the browser can open one, and is picked, remembered and opened", async () => {
        start("");
        const kept = new FakeLibrary(), folders = new FakeFolders(kept.done);
        useLibrary(kept, false, folders);
        await app.settle();
        expect([isShown("openProjectFolder"), text("openProjectFolder")]).toEqual([true, OPEN_FOLDER_TEXT]);
        folders.picked = undefined;
        await app.click(app.named("startScreen.openProjectFolder"));
        await app.settle();
        expect(opener.asked).toEqual([]);
        folders.picked = {id: 7, name: "race-folder"};
        await app.click(app.named("startScreen.openProjectFolder"));
        await app.settle();
        expect([kept.done.filter(each => each !== "keep storage"), opener.asked]).toEqual([["pick folder", "pick folder", "open folder 7"], ["race"]]);
        app.dispose();
        start("");
        useLibrary(new FakeLibrary());
        await app.settle();
        expect(isShown("openProjectFolder")).toBe(false);
    });

    test("a remembered folder asks the browser with one press, and removing it says that the files stay", async () => {
        start("");
        const kept = new FakeLibrary(folderProject(7)), folders = new FakeFolders(kept.done);
        folders.allows = false;
        useLibrary(kept, false, folders);
        await app.settle();
        expect([text("project0State").startsWith("folder race-folder on this computer"), isShown("project0Rename"), isShown("project0Duplicate"), isShown("project0Export"), text("project0Delete")]).toEqual([true, false, false, false, FORGET_FOLDER_TEXT]);
        await app.click(app.named("startScreen.project0Open"));
        await app.settle();
        expect([kept.done.filter(each => each !== "keep storage"), opener.asked, text("libraryProblem")]).toEqual([["ask for 7"], [], folderRefused("race-folder")]);
        folders.allows = true;
        await app.click(app.named("startScreen.project0Open"));
        await app.settle();
        expect(opener.asked).toEqual(["race"]);
        opener.answer({kind: "failed", problem: "gone"});
        await app.settle();
        await app.click(app.named("startScreen.project0Delete"));
        const [question] = app.project.prompts.pendingChoices.splice(0);
        expect([question.options.message, question.options.choices.map(({label}) => label)]).toEqual([folderStays("race-folder"), [FORGET_FOLDER_TEXT]]);
        question.answer("delete");
        await app.settle();
        expect(kept.done.at(-1)).toBe("delete race");
    });

    test("an example is copied before it opens, and a zip is picked, imported and opened", async () => {
        start("");
        const kept = new FakeLibrary();
        useLibrary(kept, true);
        await app.settle();
        expect([app.shownTexts().includes(NO_PROJECTS_TEXT), app.shownTexts().includes(BEST_ON_COMPUTER_TEXT), text("example0")]).toEqual([true, true, "First game"]);
        await app.click(app.named("startScreen.example0"));
        await app.settle();
        opener.answer({kind: "failed", problem: "broken"});
        await app.settle();
        expect([kept.done, opener.asked, app.shownTexts().includes("broken")]).toEqual([["keep storage", "copy example first-game"], ["first-game"], true]);
        await app.click(app.named("startScreen.import"));
        await app.settle();
        expect([kept.done.slice(2), opener.asked]).toEqual([["pick .zip", "import 3"], ["first-game", "imported"]]);
    });

    test("deleting asks first and offers an export; a failed export is shown and the project stays", async () => {
        start("");
        const kept = new FakeLibrary(storedProject("space", "Space Race"));
        useLibrary(kept);
        await app.settle();
        await app.click(app.named("startScreen.project0Delete"));
        const [question] = app.project.prompts.pendingChoices.splice(0);
        expect(question.options.message).toBe("This deletes the project from this browser for good. You have not exported it since its last change.");
        kept.failure = "the disk is full";
        question.answer("export");
        await app.settle();
        expect([app.shownTexts().includes("the disk is full"), kept.projects.length]).toEqual([true, 1]);
        kept.failure = undefined;
        await app.click(app.named("startScreen.project0Export"));
        await app.settle();
        expect(kept.done.slice(-2)).toEqual(["zip space", "save space-race.zip"]);
        await app.click(app.named("startScreen.project0Delete"));
        app.project.prompts.pendingChoices.splice(0)[0].answer("delete");
        await app.settle();
        expect([kept.projects.length, app.shownTexts().includes(NO_PROJECTS_TEXT)]).toEqual([0, true]);
    });

    test("more projects than fit are turned page by page, and a full storage is named", async () => {
        start("");
        const kept = new FakeLibrary(...Array.from({length: 7}, (_, index) => storedProject(`game-${index}`, `Game ${index}`)));
        kept.trouble = StorageTrouble.Full;
        useLibrary(kept);
        await app.settle();
        expect([text("project4Open"), app.shownTexts().includes(STORAGE_FULL_NOW)]).toEqual(["Game 4", true]);
        await app.click(app.named("startScreen.older"));
        await app.settle();
        expect([text("project0Open"), text("project1Open"), app.world.entityManager.isEnabled(app.named("startScreen.project2"))]).toEqual(["Game 5", "Game 6", false]);
    });

    test("Close Project tears the open project down and brings the screen back, from which a project opens again", async () => {
        start("?project=demo/2d");
        await app.settle();
        opener.answer({kind: "opened", path: "/repo/demo/2d", name: "2D"});
        const workspace = await app.openWorkspace();
        const close = app.project.commands.file.closeProject;
        expect([app.modalCount, close.stateAlone().enabled]).toEqual([0, true]);
        close.runAlone();
        await app.settle();
        expect([app.project.session, app.project.workspace, app.session.running]).toEqual([undefined, undefined, false]);
        expect([app.modalCount, text("recent0Open"), text("recent0Path"), close.stateAlone().reason]).toEqual([1, "2D", "/repo/demo/2d", NO_PROJECT_OPEN_REASON]);
        await app.typeAndSubmit(app.named("startScreen.folder"), "demo/3d");
        opener.answer({kind: "opened", path: "/repo/demo/3d", name: "3D"});
        const reopened = await app.openWorkspace();
        expect([opener.asked, app.modalCount, reopened === workspace, app.project.workspace]).toEqual([["demo/2d", "demo/3d"], 0, false, reopened]);
    });

    test("Open a Folder in the File menu leaves the open project only once a folder was chosen", async () => {
        start("?project=demo/2d");
        const kept = new FakeLibrary(), folders = new FakeFolders(kept.done);
        useLibrary(kept, false, folders);
        await app.settle();
        opener.answer({kind: "opened", path: "/repo/demo/2d", name: "2D"});
        const workspace = await app.openWorkspace(), {openFolder} = app.project.commands.file;
        folders.picked = undefined;
        openFolder.runWith(undefined);
        await app.settle();
        expect([app.project.workspace === workspace, opener.asked]).toEqual([true, ["demo/2d"]]);
        folders.picked = {id: 7, name: "race-folder"};
        openFolder.runWith(undefined);
        await app.settle();
        expect([app.project.workspace === workspace, opener.asked]).toEqual([false, ["demo/2d", "race"]]);
    });

    test("a typed folder that is not a project shows why and keeps the screen open", async () => {
        start("");
        await app.settle();
        expect(app.shownTexts().includes(NO_RECENT_PROJECTS_TEXT)).toBe(true);
        await app.frame({type: "text", text: "notes"});
        await app.press(Key.Enter);
        opener.answer({kind: "failed", problem: NOT_A_PROJECT});
        await app.settle();
        expect([opener.asked, app.modalCount, text("problem")]).toEqual([["notes"], 1, NOT_A_PROJECT]);
    });

    test("a typed folder does not open when another button is pressed", async () => {
        start("");
        await app.settle();
        await app.frame({type: "text", text: "notes"});
        await app.click(app.named("startScreen.newProject"));
        await app.settle();
        expect([opener.asked, app.shownTexts().includes(NEW_PROJECT_TITLE)]).toEqual([[], true]);
    });

    test("the code of an invitation is used once and leaves the launch parameters", async () => {
        opener.shared = true;
        start(`?pairing-code=${TYPED_CODE}`);
        await app.settle();
        expect([opener.codes, app.world.resources.get(LaunchParameters).get("pairing-code")]).toEqual([[TYPED_CODE], undefined]);
    });

    test("a shared server that wants pairing brings the screen with the pairing row, and a typed code opens the shared project", async () => {
        opener.shared = true;
        start("");
        await app.settle();
        expect([opener.asked, app.modalCount]).toEqual([[SHARED_ORIGIN], 0]);
        opener.answer({kind: "needsPairing", problem: PAIR_FIRST});
        await app.settle();
        expect([app.modalCount, app.world.entityManager.isEnabled(app.named("startScreen.pairing")), text("pairingHeading"), text("problem")]).toEqual([1, true, PAIRING_HEADING, PAIR_FIRST]);
        expect([app.shownTexts().includes(PAIRING_HEADING), app.shownTexts().includes(OPEN_FOLDER_HEADING)]).toEqual([true, false]);
        await app.typeAndSubmit(app.named("startScreen.pairingCode"), TYPED_CODE);
        expect([opener.asked, opener.codes]).toEqual([[SHARED_ORIGIN, SHARED_ORIGIN], [undefined, TYPED_CODE]]);
        opener.answer({kind: "opened", path: SHARED_ORIGIN, name: "2D"});
        await app.settle();
        expect(app.modalCount).toBe(0);
    });

    test("a project from the launch parameters opens without the screen, which appears only if that fails", async () => {
        start("?project=demo/2d");
        await app.settle();
        expect([opener.asked, app.modalCount]).toEqual([["demo/2d"], 0]);
        opener.answer({kind: "failed", problem: NOT_A_PROJECT});
        await app.settle();
        expect([app.modalCount, text("problem")]).toEqual([1, NOT_A_PROJECT]);
        expect([app.shownTexts().includes(PAIRING_HEADING), app.shownTexts().includes(OPEN_FOLDER_HEADING)]).toEqual([false, true]);
    });

    test("a page that may open no folder says at once what to do instead, unless a project was named for it", async () => {
        opener.refusal = NESTED_PROJECT_NEEDED;
        start("");
        await app.settle();
        expect([app.modalCount, text("problem"), opener.asked]).toEqual([1, NESTED_PROJECT_NEEDED, []]);
        app.dispose();
        start("?project=demo/2d");
        await app.settle();
        expect([opener.asked, app.modalCount]).toEqual([["demo/2d"], 0]);
    });

    test("New Project opens a form over the screen that makes the project in the last project's folder, then opens it and lists it", async () => {
        start("");
        const storage = editorKeyValueStorage(editorAppStorageOf(app.world));
        rememberRecentProject(storage, "~/games/pong", "Pong", 1);
        await openNewProjectForm();
        expect([app.modalCount, app.shownTexts().includes(NEW_PROJECT_TITLE), app.component(app.named("newProject.parentFolder"), UiTextField).text]).toEqual([2, true, "~/games"]);
        await app.pickDropdownOption(app.named("newProject.template"), TEMPLATE_3D_INDEX);
        await app.typeAndSubmit(app.named("newProject.name"), "Space Race");
        await app.settle();
        const request = {name: "Space Race", parentFolder: "~/games", template: "3d"};
        expect([opener.created, formText("busy")]).toEqual([[{projectFolder: "~/games/space-race", request}], creatingText("~/games/space-race")]);
        opener.answer({kind: "opened", path: "/home/me/games/space-race", name: "Space Race"});
        await app.settle();
        expect([app.modalCount, readRecentProjects(storage).map(project => project.name)]).toEqual([0, ["Space Race", "Pong"]]);
    });

    test("a refused folder and a blank name show inline in the form, which stays open with the start screen behind it", async () => {
        start("");
        await openNewProjectForm();
        expect([app.component(app.named("newProject.parentFolder"), UiTextField).text, formText("preview")]).toEqual(["~", "Creates ~/my-game"]);
        retype("name", " ");
        await app.click(app.named("newProject.create"));
        await app.settle();
        expect([opener.created, formText("problem"), app.modalCount]).toEqual([[], NEW_PROJECT_NAME_NEEDED, 2]);
        retype("name", "Space Race");
        retype("parentFolder", "~/games");
        await app.click(app.named("newProject.create"));
        opener.answer({kind: "failed", problem: NOT_EMPTY});
        await app.settle();
        expect([opener.created.length, formText("problem"), formText("busy"), app.modalCount]).toEqual([1, NOT_EMPTY, "", 2]);
    });

    test("Cancel closes the form and leaves the start screen, and the form opens again blank of problems", async () => {
        start("");
        await openNewProjectForm();
        retype("name", "");
        await app.click(app.named("newProject.create"));
        await app.settle();
        await app.click(app.named("newProject.cancel"));
        await app.settle();
        expect([app.modalCount, app.shownTexts().includes(NEW_PROJECT_TITLE)]).toEqual([1, false]);
        await openNewProjectForm();
        expect([app.modalCount, formText("problem")]).toEqual([2, ""]);
    });

    test("a typed name makes nothing until Enter or Create: it may be left for the folder, or cancelled", async () => {
        start("");
        await openNewProjectForm();
        await app.focus(app.named("newProject.name"));
        await app.frame({type: "text", text: "Pong"});
        await app.focus(app.named("newProject.parentFolder"));
        await app.frame({type: "text", text: "/games"});
        await app.click(app.named("newProject.cancel"));
        await app.settle();
        expect([opener.created, app.modalCount]).toEqual([[], 1]);
    });

    test("an editor whose opener cannot create says how to make a project instead", async () => {
        start("");
        app.project.opener = {open: path => opener.open(path)};
        await openNewProjectForm();
        await app.click(app.named("newProject.create"));
        await app.settle();
        expect([formText("problem"), app.modalCount]).toEqual([NO_PROJECT_CREATION, 2]);
    });
});
