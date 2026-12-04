import {describe, expect, test} from "../../engine/testing/harness";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {CLOSE_PROJECT_PROMPT_TITLE, confirmClosingProject} from "./projectClosing";
import type {UnsavedDocuments} from "./projectClosing";

class Documents implements UnsavedDocuments {
    public saves = 0;

    public constructor(public dirty: boolean) {
    }

    public save(): Promise<void> {
        this.saves++;
        this.dirty = false;
        return Promise.resolve();
    }
}

describe("closing a project with unsaved documents", () => {
    test("with nothing unsaved it closes without asking", async () => {
        const prompts = new RecordingEditorPrompts();
        expect([await confirmClosingProject(prompts, new Documents(false)), prompts.askedTitles]).toEqual([true, []]);
    });

    test("with unsaved documents it asks: save and close, close without saving, or cancel and stay", async () => {
        const prompts = new RecordingEditorPrompts();
        const documents = new Documents(true);
        prompts.choiceAnswer = "save";
        expect([await confirmClosingProject(prompts, documents), documents.saves, prompts.askedTitles]).toEqual([true, 1, [CLOSE_PROJECT_PROMPT_TITLE]]);
        const discarded = new Documents(true);
        prompts.choiceAnswer = "discard";
        expect([await confirmClosingProject(prompts, discarded), discarded.saves]).toEqual([true, 0]);
        prompts.choiceAnswer = undefined;
        expect(await confirmClosingProject(prompts, new Documents(true))).toBe(false);
    });

    test("a save that leaves a document unsaved, like a cancelled Save As, keeps the project open", async () => {
        const prompts = new RecordingEditorPrompts();
        prompts.choiceAnswer = "save";
        const stillDirty: UnsavedDocuments = {dirty: true, save: () => Promise.resolve()};
        expect(await confirmClosingProject(prompts, stillDirty)).toBe(false);
    });

    test("a save that fails keeps the project open by failing the close", async () => {
        const prompts = new RecordingEditorPrompts();
        prompts.choiceAnswer = "save";
        const failing: UnsavedDocuments = {dirty: true, save: () => Promise.reject(new Error("disk full"))};
        const outcome = await confirmClosingProject(prompts, failing).then(String, (error: Error) => error.message);
        expect(outcome).toBe("disk full");
    });
});
