import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {LaunchParameters} from "@jsengine/engine/project";
import {UiText} from "@jsengine/engine/ui";
import {NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import type {ProjectOpener, ProjectOpening, ProjectServerProbe} from "../../model/projectStart";
import {editorKeyValueStorage, readRecentProjects, rememberRecentProject} from "../../model/recentProjects";
import {DialogTestWorld} from "./dialogTestWorld";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppStartScreenSystem} from "./startScreen";
import {NO_RECENT_PROJECTS_TEXT, PAIRING_HEADING, START_SCREEN_TITLE} from "./startScreenModal";
import {openingText} from "./startScreenState";

const NOT_A_PROJECT = "/repo/notes is not a JsEngine project: no jsengine.project.json";
const SHARED_ORIGIN = "http://192.168.1.20:8090";
const PAIR_FIRST = "This project server is shared from another machine: type the pairing code";
const TYPED_CODE = "ABCD-EFGH-JKMN";

class AnsweringOpener implements ProjectOpener {
    public readonly asked: string[] = [];
    public readonly codes: (string | undefined)[] = [];
    public shared = false;
    private _answer: ((opening: ProjectOpening) => void) | undefined;

    public open(projectPath: string, pairingCodeOrNone?: string): Promise<ProjectOpening> {
        this.asked.push(projectPath);
        this.codes.push(pairingCodeOrNone);
        return new Promise(resolve => this._answer = resolve);
    }

    public probe(): Promise<ProjectServerProbe> {
        return Promise.resolve(this.shared ? {kind: "shared", label: SHARED_ORIGIN} : {kind: "local"});
    }

    public answer(opening: ProjectOpening): void {
        this._answer?.(opening);
    }
}

describe("EditorAppStartScreenSystem (the editor app without --project)", () => {
    let app: DialogTestWorld;
    let opener: AnsweringOpener;

    function start(query: string): DialogTestWorld {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppStartScreenSystem]);
        app.world.resources.insert(LaunchParameters.fromQuery(query));
        app.project.opener = opener;
        return app;
    }

    function text(name: string): string {
        return app.component(app.named(`startScreen.${name}`), UiText).text;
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

    test("a shared server that wants pairing brings the screen with the pairing row, and a typed code opens the shared project", async () => {
        opener.shared = true;
        start("");
        await app.settle();
        expect([opener.asked, app.modalCount]).toEqual([[SHARED_ORIGIN], 0]);
        opener.answer({kind: "needsPairing", problem: PAIR_FIRST});
        await app.settle();
        expect([app.modalCount, app.world.entityManager.isEnabled(app.named("startScreen.pairing")), text("pairingHeading"), text("problem")]).toEqual([1, true, PAIRING_HEADING, PAIR_FIRST]);
        await app.typeAndSubmit(app.named("startScreen.pairingCode"), TYPED_CODE);
        expect([opener.asked, opener.codes]).toEqual([[SHARED_ORIGIN, SHARED_ORIGIN], [undefined, TYPED_CODE]]);
        opener.answer({kind: "opened", path: SHARED_ORIGIN, name: "2D"});
        await app.settle();
        expect(app.modalCount).toBe(0);
    });

    test("the pairing row stays hidden while the server needs none", async () => {
        start("");
        await app.settle();
        expect([opener.asked, app.world.entityManager.isEnabled(app.named("startScreen.pairing"))]).toEqual([[], false]);
    });

    test("a project from the launch parameters opens without the screen, which appears only if that fails", async () => {
        start("?project=demo/2d");
        await app.settle();
        expect([opener.asked, app.modalCount]).toEqual([["demo/2d"], 0]);
        opener.answer({kind: "failed", problem: NOT_A_PROJECT});
        await app.settle();
        expect([app.modalCount, text("problem")]).toEqual([1, NOT_A_PROJECT]);
    });
});
