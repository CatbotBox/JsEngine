import {describe, expect, test} from "../../engine/testing/harness";
import {defaultNewProjectParent, HOME_FOLDER, NEW_PROJECT_NAME_NEEDED, newProjectFolderName, newProjectFolderPath, newProjectPreview, newProjectRequestProblem, PARENT_FOLDER_NEEDED} from "./newProjectForm";

const OPENED_AT_MS = 1;

function recent(...paths: string[]) {
    return paths.map(path => ({path, name: path, openedAtMs: OPENED_AT_MS}));
}

describe("the new project form", () => {
    test("the folder is named after the project in lower case with dashes, keeping letters from any script", () => {
        expect(["Space Race", "  My  Game!! 2 ", "Café Ünïcode", "***", "ゲーム"].map(newProjectFolderName)).toEqual(["space-race", "my-game-2", "café-ünïcode", "new-project", "ゲーム"]);
    });

    test("the folder path joins the parent without doubling separators, and the preview says it or asks for the parent", () => {
        expect([
            newProjectFolderPath({name: "Pong", parentFolder: "~/games/"}),
            newProjectFolderPath({name: "Pong", parentFolder: "C:\\games\\"}),
            newProjectPreview({name: "Pong", parentFolder: " ~ "}),
            newProjectPreview({name: "Pong", parentFolder: " "}),
        ]).toEqual(["~/games/pong", "C:\\games/pong", "Creates ~/pong", PARENT_FOLDER_NEEDED]);
    });

    test("the parent defaults to the folder holding the latest project on a path, else the home folder", () => {
        expect([
            defaultNewProjectParent(recent("http://192.168.1.20:8090", "/home/me/games/pong", "/srv/other")),
            defaultNewProjectParent(recent("http://192.168.1.20:8090")),
            defaultNewProjectParent(recent("pong")),
            defaultNewProjectParent([]),
        ]).toEqual(["/home/me/games", HOME_FOLDER, HOME_FOLDER, HOME_FOLDER]);
    });

    test("a request needs a name the manifest takes and a parent folder", () => {
        expect([
            newProjectRequestProblem({name: " ", parentFolder: "~", template: "empty"}),
            newProjectRequestProblem({name: "Pong", parentFolder: "", template: "empty"}),
            newProjectRequestProblem({name: "Pong", parentFolder: "~", template: "2d"}),
        ]).toEqual([NEW_PROJECT_NAME_NEEDED, PARENT_FOLDER_NEEDED, undefined]);
        expect(newProjectRequestProblem({name: "P".repeat(81), parentFolder: "~", template: "2d"})).toBe("\"name\" has 81 characters; a project's name has at most 80");
        expect(newProjectFolderName("W ".repeat(1_000_000)).length).toBeLessThan(81);
    });
});
