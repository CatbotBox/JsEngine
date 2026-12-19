import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {NEW_PROJECT_NAME_NEEDED, NO_PROJECT_CREATION} from "./newProjectForm";
import type {NewProjectRequest} from "./newProjectForm";
import {FOLDER_PATH_NEEDED, PAIRING_CODE_NEEDED, ProjectStart} from "./projectStart";
import type {ProjectOpener, ProjectOpening, ProjectServerProbe} from "./projectStart";
import {editorKeyValueStorage, readRecentProjects, rememberRecentProject} from "./recentProjects";

const NOW_MS = 1000;
const NOT_A_PROJECT = "/repo/notes is not a JsEngine project: no jsengine.project.json";
const SHARED_ORIGIN = "http://192.168.1.20:8090";
const CODE = "ABCD-EFGH-JKMN";
const PAIR_FIRST = "This project server is shared from another machine: type the pairing code";

class AnsweringOpener implements ProjectOpener {
    public readonly asked: string[] = [];
    public readonly codes: (string | undefined)[] = [];
    private _answer: ((opening: ProjectOpening) => void) | undefined;

    public open(projectPath: string, pairingCodeOrNone?: string): Promise<ProjectOpening> {
        this.asked.push(projectPath);
        this.codes.push(pairingCodeOrNone);
        return new Promise(resolve => this._answer = resolve);
    }

    public answer(opening: ProjectOpening): void {
        this._answer?.(opening);
    }
}

class CreatingOpener extends AnsweringOpener {
    public readonly created: string[] = [];

    public create(projectFolder: string, _request: NewProjectRequest): Promise<ProjectOpening> {
        this.created.push(projectFolder);
        return this.open(projectFolder);
    }
}

const SPACE_RACE: NewProjectRequest = {name: "Space Race", parentFolder: "~/games/", template: "2d"};
const NOT_EMPTY = "~/games/space-race is not empty (it holds notes.txt); a new project needs an empty folder: pick an empty folder or a new folder name";

class ProbingOpener extends AnsweringOpener {
    public constructor(private readonly _probe: ProjectServerProbe) {
        super();
    }

    public probe(): Promise<ProjectServerProbe> {
        return Promise.resolve(this._probe);
    }
}

async function settled(): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, 0));
}

function startOver(storage = new MemoryEditorStorage()): {start: ProjectStart, storage: MemoryEditorStorage} {
    return {start: new ProjectStart(editorKeyValueStorage(storage), () => NOW_MS), storage};
}

describe("ProjectStart (the start screen's open flow over the shared recent projects)", () => {
    test("opening a typed folder shows it as opening, then remembers the server's path and the project name", async () => {
        const {start, storage} = startOver();
        const opener = new AnsweringOpener();
        const opening = start.open("  demo/2d ", opener);
        expect([start.phase, start.openingPath, start.screenShown, opener.asked]).toEqual(["opening", "demo/2d", true, ["demo/2d"]]);
        opener.answer({kind: "opened", path: "/repo/demo/2d", name: "2D"});
        await opening;
        expect([start.phase, start.screenShown]).toEqual(["opened", false]);
        expect(readRecentProjects(editorKeyValueStorage(storage))).toEqual([{path: "/repo/demo/2d", name: "2D", openedAtMs: NOW_MS}]);
    });

    test("a failed open returns to choosing with the problem; an empty path asks for one and opens nothing", async () => {
        const {start} = startOver();
        const opener = new AnsweringOpener();
        await start.open("   ", opener);
        expect([start.phase, start.problem, opener.asked]).toEqual(["choosing", FOLDER_PATH_NEEDED, []]);
        const opening = start.open("notes", opener);
        opener.answer({kind: "failed", problem: NOT_A_PROJECT});
        await opening;
        expect([start.phase, start.problem, start.recent]).toEqual(["choosing", NOT_A_PROJECT, []]);
    });

    test("a project opened from the launch parameters keeps the screen hidden unless it fails, and a second open waits", async () => {
        const {start} = startOver();
        const opener = new AnsweringOpener();
        const opening = start.open("demo/3d", opener, "launch");
        await start.open("demo/2d", opener);
        expect([start.screenShown, opener.asked]).toEqual([false, ["demo/3d"]]);
        opener.answer({kind: "failed", problem: "Could not build 3D"});
        await opening;
        expect([start.screenShown, start.problem]).toEqual([true, "Could not build 3D"]);
    });

    test("closing an opened project, even one from the launch parameters, shows the screen again with the project at the top of the recent list, ready to open again", async () => {
        const {start} = startOver();
        const opener = new AnsweringOpener();
        start.close();
        expect(start.phase).toBe("choosing");
        const launched = start.open("demo/3d", opener, "launch");
        opener.answer({kind: "opened", path: "/repo/demo/3d", name: "3D"});
        await launched;
        start.close();
        expect([start.phase, start.screenShown, start.recent.map(project => project.name)]).toEqual(["choosing", true, ["3D"]]);
        const reopening = start.open("/repo/demo/3d", opener);
        expect([start.phase, start.screenShown, opener.asked]).toEqual(["opening", true, ["demo/3d", "/repo/demo/3d"]]);
        opener.answer({kind: "opened", path: "/repo/demo/3d", name: "3D"});
        await reopening;
        expect(start.phase).toBe("opened");
    });

    test("without a launched project a shared server opens at once, passing the launch's pairing code; a local one waits", async () => {
        const {start} = startOver();
        const shared = new ProbingOpener({kind: "shared", label: SHARED_ORIGIN});
        const beginning = start.begin("", CODE, shared);
        await settled();
        expect([shared.asked, shared.codes, start.screenShown]).toEqual([[SHARED_ORIGIN], [CODE], false]);
        shared.answer({kind: "opened", path: SHARED_ORIGIN, name: "2D"});
        await beginning;
        expect(start.phase).toBe("opened");
        const local = new ProbingOpener({kind: "local"});
        const {start: localStart} = startOver();
        await localStart.begin("", undefined, local);
        expect([local.asked, localStart.phase]).toEqual([[], "choosing"]);
        const launched = new AnsweringOpener();
        const {start: launchedStart} = startOver();
        void launchedStart.begin("demo/2d", undefined, launched);
        expect(launched.asked).toEqual(["demo/2d"]);
    });

    test("a server that needs pairing shows the pairing row; a code opens the same project again with it", async () => {
        const {start} = startOver();
        const opener = new ProbingOpener({kind: "shared", label: SHARED_ORIGIN});
        const beginning = start.begin("", undefined, opener);
        await settled();
        opener.answer({kind: "needsPairing", problem: PAIR_FIRST});
        await beginning;
        expect([start.phase, start.screenShown, start.pairingNeeded, start.problem]).toEqual(["choosing", true, true, PAIR_FIRST]);
        await start.pair("  ", opener);
        expect([start.problem, opener.asked.length]).toEqual([PAIRING_CODE_NEEDED, 1]);
        const pairing = start.pair(CODE, opener);
        expect([opener.asked, opener.codes]).toEqual([[SHARED_ORIGIN, SHARED_ORIGIN], [undefined, CODE]]);
        opener.answer({kind: "opened", path: SHARED_ORIGIN, name: "2D"});
        await pairing;
        expect([start.phase, start.pairingNeeded]).toEqual(["opened", false]);
    });

    test("recent projects come from storage and forgetting one removes it there too", () => {
        const storage = new MemoryEditorStorage();
        rememberRecentProject(editorKeyValueStorage(storage), "/repo/demo/2d", "2D", 1);
        rememberRecentProject(editorKeyValueStorage(storage), "/repo/demo/3d", "3D", 2);
        const {start} = startOver(storage);
        expect(start.recent.map(project => project.name)).toEqual(["3D", "2D"]);
        start.forget("/repo/demo/3d");
        expect([start.recent.map(project => project.name), readRecentProjects(editorKeyValueStorage(storage)).length]).toEqual([["2D"], 1]);
    });

    test("creating a project makes it in a folder named after it, then opens it, lists it and hides the form", async () => {
        const {start, storage} = startOver();
        const opener = new CreatingOpener();
        start.openNewProject();
        const creating = start.create(SPACE_RACE, opener);
        expect([start.creating, start.phase, start.openingPath, opener.created]).toEqual([true, "opening", "~/games/space-race", ["~/games/space-race"]]);
        opener.answer({kind: "opened", path: "/home/me/games/space-race", name: "Space Race"});
        await creating;
        expect([start.creating, start.phase, start.newProjectShown, start.problem]).toEqual([false, "opened", false, undefined]);
        expect(readRecentProjects(editorKeyValueStorage(storage)).map(project => project.path)).toEqual(["/home/me/games/space-race"]);
    });

    test("a refused creation keeps the form with the problem, and the start screen's own problem line stays clear", async () => {
        const {start} = startOver();
        const opener = new CreatingOpener();
        start.openNewProject();
        const creating = start.create(SPACE_RACE, opener);
        opener.answer({kind: "failed", problem: NOT_EMPTY});
        await creating;
        expect([start.phase, start.newProjectShown, start.newProjectProblem, start.problem, start.creating]).toEqual(["choosing", true, NOT_EMPTY, undefined, false]);
        start.closeNewProject();
        expect([start.newProjectShown, start.newProjectProblem]).toEqual([false, undefined]);
    });

    test("a blank name or an opener that cannot create is answered in the form without asking anything", async () => {
        const {start} = startOver();
        const opener = new CreatingOpener();
        start.openNewProject();
        await start.create({...SPACE_RACE, name: "  "}, opener);
        expect([start.newProjectProblem, opener.created, start.phase]).toEqual([NEW_PROJECT_NAME_NEEDED, [], "choosing"]);
        await start.create(SPACE_RACE, new AnsweringOpener());
        expect([start.newProjectProblem, start.phase]).toEqual([NO_PROJECT_CREATION, "choosing"]);
    });
});
