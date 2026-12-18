import {describe, expect, test} from "../../engine/testing/harness";
import type {ChoiceOptions} from "./editorPrompts";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {CLOSING_PROJECT, confirmLeavingUnsavedDocuments, QUITTING, UNSAVED_CHANGES_PROMPT} from "./projectClosing";
import type {LeavingPrompt, UnsavedDocuments} from "./projectClosing";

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

class AskedPrompts extends RecordingEditorPrompts {
    public asked: ChoiceOptions<unknown> | undefined;

    public override askForChoice<T>(options: ChoiceOptions<T>): Promise<T | undefined> {
        this.asked = options;
        return super.askForChoice(options);
    }
}

const LEAVINGS: readonly [string, LeavingPrompt, readonly string[]][] = [
    ["closing a project", CLOSING_PROJECT, ["Save and Close", "Close Without Saving"]],
    ["quitting the editor", QUITTING, ["Save and Quit", "Quit Without Saving"]],
];

for (const [name, leaving, labels] of LEAVINGS) {
    describe(`${name} with unsaved documents`, () => {
        test("with nothing unsaved it goes ahead without asking", async () => {
            const prompts = new RecordingEditorPrompts();
            expect([await confirmLeavingUnsavedDocuments(prompts, new Documents(false), leaving), prompts.askedTitles]).toEqual([true, []]);
        });

        test("with unsaved documents it asks with its title, saying that a scene, a data asset, a blueprint graph or the project settings are unsaved", async () => {
            const prompts = new AskedPrompts();
            await confirmLeavingUnsavedDocuments(prompts, new Documents(true), leaving);
            const asked = prompts.asked!;
            expect([asked.title, asked.message, asked.choices.map(choice => choice.label), asked.choices.find(choice => choice.primary === true)?.label])
                .toEqual([leaving.title, UNSAVED_CHANGES_PROMPT, labels, labels[0]]);
        });

        test("saving saves the documents and goes ahead", async () => {
            const prompts = new RecordingEditorPrompts();
            const documents = new Documents(true);
            prompts.choiceAnswer = "save";
            expect([await confirmLeavingUnsavedDocuments(prompts, documents, leaving), documents.saves, prompts.askedTitles]).toEqual([true, 1, [leaving.title]]);
        });

        test("leaving without saving goes ahead and saves nothing", async () => {
            const prompts = new RecordingEditorPrompts();
            const discarded = new Documents(true);
            prompts.choiceAnswer = "discard";
            expect([await confirmLeavingUnsavedDocuments(prompts, discarded, leaving), discarded.saves, discarded.dirty]).toEqual([true, 0, true]);
        });

        test("cancelling stays and saves nothing", async () => {
            const prompts = new RecordingEditorPrompts();
            const documents = new Documents(true);
            prompts.choiceAnswer = undefined;
            expect([await confirmLeavingUnsavedDocuments(prompts, documents, leaving), documents.saves]).toEqual([false, 0]);
        });

        test("a save that leaves a document unsaved, like a cancelled Save As or a failed project settings save, stays", async () => {
            const prompts = new RecordingEditorPrompts();
            prompts.choiceAnswer = "save";
            const stillDirty: UnsavedDocuments = {dirty: true, save: () => Promise.resolve()};
            expect(await confirmLeavingUnsavedDocuments(prompts, stillDirty, leaving)).toBe(false);
        });

        test("a save that throws stays by failing", async () => {
            const prompts = new RecordingEditorPrompts();
            prompts.choiceAnswer = "save";
            const failing: UnsavedDocuments = {dirty: true, save: () => Promise.reject(new Error("disk full"))};
            const outcome = await confirmLeavingUnsavedDocuments(prompts, failing, leaving).then(String, (error: Error) => error.message);
            expect(outcome).toBe("disk full");
        });
    });
}
