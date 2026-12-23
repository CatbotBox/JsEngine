import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {UiDropdown, UiTextField} from "@jsengine/engine/ui";
import type {ChosenSavePath, SavePathOptions} from "../../model/editorPrompts";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppSavePathPromptSystem} from "./savePathPrompt";
import {FOLDER_LABEL, NAME_LABEL} from "./savePathPromptModal";
import {CANCEL_TEXT} from "./textPromptModal";

const TAKEN_PROBLEM = "scenes/taken.scene.json is open in the Level tab; close it there first";
const LEVELS_FOLDER_INDEX = 2;
const OPTIONS: SavePathOptions = {
    title: "Save scene as",
    folders: ["", "scenes", "scenes/levels"],
    folder: "scenes",
    name: "untitled",
    extension: ".scene.json",
    rootLabel: "Game",
    confirmText: "Save",
    validate: (folder, name) => `${folder}/${name.trim()}` === "scenes/taken" ? TAKEN_PROBLEM : undefined,
};
const NOT_ANSWERED = null;

describe("EditorAppSavePathPromptSystem (Save As and untitled saves in the editor app)", () => {
    let app: DialogTestWorld;
    let answer: ChosenSavePath | undefined | null;

    beforeEach(async () => {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppSavePathPromptSystem]);
        answer = NOT_ANSWERED;
        void app.project.prompts.askForSavePath(OPTIONS).then(value => answer = value);
        await app.settle();
    });

    afterEach(() => app.dispose());

    test("shows the folders with the project root's label, the starting folder, the name and the extension", () => {
        const folder = app.component(app.named("savePathPrompt.folder"), UiDropdown);
        expect([folder.options, folder.selected]).toEqual([["Game", "scenes", "scenes/levels"], 1]);
        expect(app.component(app.named("savePathPrompt.name"), UiTextField).text).toBe(OPTIONS.name);
        expect([OPTIONS.title, FOLDER_LABEL, NAME_LABEL, OPTIONS.extension, OPTIONS.confirmText, CANCEL_TEXT].every(text => app.shownTexts().includes(text))).toBe(true);
    });

    test("Enter answers with the chosen folder and the trimmed name typed over the selected one", async () => {
        await app.frame({type: "text", text: " level1 "});
        await app.press(Key.Enter);
        expect([answer, app.modalCount]).toEqual([{folder: "scenes", name: "level1"}, 0]);
    });

    test("a validation problem keeps the dialog open; another folder from the list is then saved into", async () => {
        await app.frame({type: "text", text: "taken"});
        await app.press(Key.Enter);
        expect([answer, app.modalCount, app.shownTexts().includes(TAKEN_PROBLEM)]).toEqual([NOT_ANSWERED, 1, true]);
        app.component(app.named("savePathPrompt.folder"), UiDropdown).selected = LEVELS_FOLDER_INDEX;
        await app.click(app.named("savePathPrompt.confirm"));
        expect([answer, app.modalCount]).toEqual([{folder: "scenes/levels", name: "taken"}, 0]);
    });

    test("a typed name waits for its folder: pressing the folder list or Cancel does not save", async () => {
        await app.frame({type: "text", text: "level1"});
        await app.click(app.named("savePathPrompt.folder"));
        expect([answer, app.modalCount]).toEqual([NOT_ANSWERED, 1]);
        await app.press(Key.Escape);
        await app.focus(app.named("savePathPrompt.name"));
        await app.frame({type: "text", text: "level2"});
        await app.click(app.named("savePathPrompt.cancel"));
        expect([answer, app.modalCount]).toEqual([undefined, 0]);
    });

    test("Cancel and Escape answer nothing", async () => {
        await app.click(app.named("savePathPrompt.cancel"));
        expect([answer, app.modalCount]).toEqual([undefined, 0]);
        void app.project.prompts.askForSavePath(OPTIONS).then(value => answer = value);
        answer = NOT_ANSWERED;
        await app.settle();
        await app.press(Key.Escape);
        expect([answer, app.modalCount]).toEqual([undefined, 0]);
    });
});
