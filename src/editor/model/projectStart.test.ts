import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {FOLDER_PATH_NEEDED, ProjectStart} from "./projectStart";
import type {ProjectOpener, ProjectOpening} from "./projectStart";
import {editorKeyValueStorage, readRecentProjects, rememberRecentProject} from "./recentProjects";

const NOW_MS = 1000;
const NOT_A_PROJECT = "/repo/notes is not a JsEngine project: no jsengine.project.json";

class AnsweringOpener implements ProjectOpener {
    public readonly asked: string[] = [];
    private _answer: ((opening: ProjectOpening) => void) | undefined;

    public open(projectPath: string): Promise<ProjectOpening> {
        this.asked.push(projectPath);
        return new Promise(resolve => this._answer = resolve);
    }

    public answer(opening: ProjectOpening): void {
        this._answer?.(opening);
    }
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

    test("recent projects come from storage and forgetting one removes it there too", () => {
        const storage = new MemoryEditorStorage();
        rememberRecentProject(editorKeyValueStorage(storage), "/repo/demo/2d", "2D", 1);
        rememberRecentProject(editorKeyValueStorage(storage), "/repo/demo/3d", "3D", 2);
        const {start} = startOver(storage);
        expect(start.recent.map(project => project.name)).toEqual(["3D", "2D"]);
        start.forget("/repo/demo/3d");
        expect([start.recent.map(project => project.name), readRecentProjects(editorKeyValueStorage(storage)).length]).toEqual([["2D"], 1]);
    });
});
