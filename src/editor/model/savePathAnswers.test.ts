import {describe, expect, test} from "../../engine/testing/harness";
import type {SavePathOptions} from "./editorPrompts";
import {savePathAnswerOf, savePathFolderAt, savePathFolderIndex, savePathFolderLabels} from "./savePathAnswers";

const TAKEN_PROBLEM = "scenes/taken.scene.json is open in another tab";
const OPTIONS: SavePathOptions = {
    title: "Save scene as",
    folders: ["", "scenes", "scenes/levels"],
    folder: "scenes",
    name: "untitled",
    extension: ".scene.json",
    rootLabel: "Game",
    confirmText: "Save",
    validate: (folder, name) => name.trim().length === 0 ? "Name the file" : `${folder}/${name.trim()}` === "scenes/taken" ? TAKEN_PROBLEM : undefined,
};

describe("save path answers (the save-path prompt's rules, shared by both editors)", () => {
    test("the project root is listed under its label and the starting folder is preselected, falling back to the first", () => {
        expect(savePathFolderLabels(OPTIONS)).toEqual(["Game", "scenes", "scenes/levels"]);
        expect(savePathFolderIndex(OPTIONS)).toBe(1);
        expect(savePathFolderIndex({...OPTIONS, folder: "elsewhere"})).toBe(0);
        expect([savePathFolderAt(OPTIONS, 2), savePathFolderAt({...OPTIONS, folders: []}, 0)]).toEqual(["scenes/levels", "scenes"]);
    });

    test("an accepted answer trims the name, and a validation problem is passed back instead", () => {
        expect(savePathAnswerOf(OPTIONS, "scenes/levels", "  level1  ")).toEqual({kind: "chosen", chosen: {folder: "scenes/levels", name: "level1"}});
        expect(savePathAnswerOf(OPTIONS, "scenes", "taken")).toEqual({kind: "problem", problem: TAKEN_PROBLEM});
        expect(savePathAnswerOf(OPTIONS, "", " ")).toEqual({kind: "problem", problem: "Name the file"});
        expect(savePathAnswerOf({...OPTIONS, validate: undefined}, "", "any")).toEqual({kind: "chosen", chosen: {folder: "", name: "any"}});
    });
});
