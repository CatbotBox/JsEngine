import {describe, expect, test} from "../../engine/testing/harness";
import {failureOf} from "../../engine/testing/promises";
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

const LEAVINGS: readonly [LeavingPrompt, readonly string[]][] = [
    [CLOSING_PROJECT, ["Save and Close", "Close Without Saving"]],
    [QUITTING, ["Save and Quit", "Quit Without Saving"]],
];

describe("closing a project or quitting the editor with unsaved documents", () => {
    test("with nothing unsaved it goes ahead without asking", async () => {
        const prompts = new RecordingEditorPrompts();
        expect([await confirmLeavingUnsavedDocuments(prompts, new Documents(false), CLOSING_PROJECT), prompts.askedTitles]).toEqual([true, []]);
    });

    test("each asks with its own title and choices, saying that a scene, a data asset, a blueprint graph or the project settings are unsaved", async () => {
        for (const [leaving, labels] of LEAVINGS) {
            const prompts = new AskedPrompts();
            await confirmLeavingUnsavedDocuments(prompts, new Documents(true), leaving);
            const asked = prompts.asked!;
            expect([asked.title, asked.message, asked.choices.map(choice => choice.label), asked.choices.find(choice => choice.primary === true)?.label])
                .toEqual([leaving.title, UNSAVED_CHANGES_PROMPT, labels, labels[0]]);
        }
    });

    test("saving saves the documents and goes ahead, leaving without saving goes ahead with them unsaved, and cancelling stays", async () => {
        const afterAnswer = async (answer: unknown): Promise<readonly [boolean, number, boolean]> => {
            const prompts = new RecordingEditorPrompts(), documents = new Documents(true);
            prompts.choiceAnswer = answer;
            return [await confirmLeavingUnsavedDocuments(prompts, documents, QUITTING), documents.saves, documents.dirty];
        };
        expect([await afterAnswer("save"), await afterAnswer("discard"), await afterAnswer(undefined)]).toEqual([[true, 1, false], [true, 0, true], [false, 0, true]]);
    });

    test("a save that leaves a document unsaved, like a cancelled Save As or a failed project settings save, stays, and one that throws fails with its reason", async () => {
        const prompts = new RecordingEditorPrompts();
        prompts.choiceAnswer = "save";
        expect(await confirmLeavingUnsavedDocuments(prompts, {dirty: true, save: () => Promise.resolve()}, CLOSING_PROJECT)).toBe(false);
        const failing: UnsavedDocuments = {dirty: true, save: () => Promise.reject(new Error("disk full"))};
        expect(await failureOf(confirmLeavingUnsavedDocuments(prompts, failing, CLOSING_PROJECT))).toBe("disk full");
    });
});
