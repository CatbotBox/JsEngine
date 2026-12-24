import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {UiModal, UiRect, UiText, UiTextField} from "@jsengine/engine/ui";
import type {ChoiceOptions, TextPromptOptions} from "../../model/editorPrompts";
import {changedControlsQuestion, KEEP_CONTROLS_OFF_ANSWER, LOAD_CONTROLS_ANSWER} from "../../model/changedControlsQuestion";
import {stopSharingQuestion} from "../../model/stopSharingQuestion";
import {CollabRole} from "../../project/collabProtocol";
import {HierarchyTestWorld} from "./hierarchyTestHarness";
import {CANCEL_TEXT} from "./textPromptModal";

const SUFFIX = ".asset.json";
const SUFFIX_PROBLEM = `The path must end in ${SUFFIX}`;
const NOT_REPEATED = false;
const KEEP_LABEL = "Keep";
const DELETE_LABEL = "Delete";
const DELETE_VALUE = "delete";
const CHOICE: ChoiceOptions<string> = {title: "Delete", message: "Delete art/hero.png? Undo (Ctrl+Z) restores it.", choices: [{label: KEEP_LABEL, value: "keep"}, {label: DELETE_LABEL, value: DELETE_VALUE, primary: true}]};
const LONG_MESSAGE = "A scene, a data asset, a blueprint graph or the project settings have unsaved changes, and this message wraps over more than two lines of the prompt.";
const DIALOG_BORDER_ROWS = 1;

interface PromptBox {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
const OPTIONS: TextPromptOptions = {
    title: "New data asset",
    label: "File path in the project",
    initialValue: `assets/stats${SUFFIX}`,
    confirmText: "Create",
    validate: value => value.endsWith(SUFFIX) ? undefined : SUFFIX_PROBLEM,
};

describe("EditorAppPrompts (the workspace's prompts drawn with engine UI)", () => {
    let app: HierarchyTestWorld;

    function frame(...events: readonly InputEvent[]): void {
        const input = app.world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        app.world.step();
    }

    async function key(pressed: Key): Promise<void> {
        frame({type: "keyDown", key: pressed, repeat: NOT_REPEATED, ...NO_MODIFIERS});
        await app.settle();
    }

    async function typed(text: string): Promise<void> {
        frame({type: "text", text});
        await app.settle();
    }

    function shownTexts(): string[] {
        const texts: string[] = [];
        new EntityQuery(app.world, [UiText]).stream({read: {text: UiText}}).forEach(({text}) => texts.push(text.text));
        return texts;
    }

    function fieldTexts(): string[] {
        const texts: string[] = [];
        new EntityQuery(app.world, [UiTextField]).stream({read: {field: UiTextField}}).forEach(({field}) => texts.push(field.text));
        return texts;
    }

    function modalCount(): number {
        return new EntityQuery(app.world, [UiModal]).entityCountIncludingDisabled();
    }

    beforeEach(() => {
        app = new HierarchyTestWorld(new MemoryPlatform());
    });

    afterEach(() => app.dispose());

    test("askForText opens a modal with the title, label and initial text, shows the validation problem and answers with the accepted text", async () => {
        let answer: string | undefined | null = null;
        void app.project.prompts.askForText(OPTIONS).then(value => answer = value);
        await app.settle();
        expect(modalCount()).toBe(1);
        expect([OPTIONS.title, OPTIONS.label, OPTIONS.confirmText, CANCEL_TEXT].every(text => shownTexts().includes(text))).toBe(true);
        expect(fieldTexts().includes(OPTIONS.initialValue)).toBe(true);
        await typed("assets/stats");
        await key(Key.Enter);
        expect([answer, shownTexts().includes(SUFFIX_PROBLEM), modalCount()]).toEqual([null, true, 1]);
        await typed(SUFFIX);
        await key(Key.Enter);
        expect([answer, modalCount()]).toEqual([`assets/stats${SUFFIX}`, 0]);
    });

    test("Escape dismisses the prompt without an answer, and the next queued prompt opens after it", async () => {
        const answers: (string | undefined)[] = [];
        void app.project.prompts.askForText(OPTIONS).then(value => answers.push(value));
        void app.project.prompts.askForText({...OPTIONS, title: "Second"}).then(value => answers.push(value));
        await app.settle();
        await key(Key.Escape);
        expect([answers, shownTexts().includes("Second")]).toEqual([[undefined], true]);
        await key(Key.Enter);
        expect(answers).toEqual([undefined, OPTIONS.initialValue]);
    });

    test("askForChoice shows the title, message, a button per choice and Cancel; Enter takes the primary choice", async () => {
        let answer: unknown = null;
        void app.project.prompts.askForChoice(CHOICE).then(value => answer = value);
        await app.settle();
        expect([modalCount(), [CHOICE.title, CHOICE.message, KEEP_LABEL, DELETE_LABEL, CANCEL_TEXT].every(text => shownTexts().includes(text))]).toEqual([1, true]);
        await key(Key.Enter);
        expect([answer, modalCount()]).toEqual([DELETE_VALUE, 0]);
    });

    test("a question that starts on No shows No in place of Cancel, and Enter answers nothing", async () => {
        const answered = app.project.prompts.askForChoice(changedControlsQuestion({revision: "r1", changes: [{who: "Ana", path: "editor/controls.ts"}]}));
        await app.settle();
        expect([KEEP_CONTROLS_OFF_ANSWER, LOAD_CONTROLS_ANSWER, CANCEL_TEXT].map(text => shownTexts().includes(text))).toEqual([true, true, false]);
        await key(Key.Enter);
        expect([await answered, modalCount()]).toEqual([undefined, 0]);
    });

    async function answerOfEnterToStop(unsavedFiles: readonly string[]): Promise<unknown> {
        const answered = app.project.prompts.askForChoice(stopSharingQuestion([{name: "Vic", role: CollabRole.Editor, unsavedFiles}]));
        await app.settle();
        await key(Key.Enter);
        expect(modalCount()).toBe(0);
        return await answered;
    }

    test("Enter keeps the sharing when somebody has unsaved changes", async () => {
        expect(await answerOfEnterToStop(["scenes/main.scene.json"])).toBe(undefined);
    });

    test("Enter stops the sharing when nobody has unsaved changes", async () => {
        expect(await answerOfEnterToStop([])).toBe(true);
    });

    function promptRect(name: string): PromptBox {
        let found: PromptBox | undefined;
        new EntityQuery(app.world, [UiRect]).stream({read: {rect: UiRect}}, {includeEntity: true}).forEach(({entity, rect}) => {
            if (app.world.entityManager.nameOf(entity) === `choicePrompt.${name}`) found = {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
        });
        if (found === undefined) throw new Error(`the choice prompt has no ${name}`);
        return found;
    }

    test("a choice prompt's list stands under its heading; a long one scrolls and leaves the buttons in the dialog", async () => {
        const lines = Array.from({length: 40}, (_, index) => `scenes/level${index}.scene.json`);
        void app.project.prompts.askForChoice({...CHOICE, list: {heading: "Used by 40 files:", lines}});
        await app.settle();
        const dialog = promptRect("dialog"), heading = promptRect("listHeading"), list = promptRect("list"), inside = promptRect("listLines"), cancel = promptRect("cancel");
        expect([heading.y + heading.height <= list.y, inside.height, list.height < inside.height, list.y + list.height <= cancel.y, cancel.y + cancel.height <= dialog.y + dialog.height - DIALOG_BORDER_ROWS]).toEqual([true, lines.length, true, true, true]);
    });

    test("a choice prompt grows to hold its wrapped message and lays out the choices, then Cancel, inside its border", async () => {
        void app.project.prompts.askForChoice({...CHOICE, message: LONG_MESSAGE});
        await app.settle();
        const dialog = promptRect("dialog"), keep = promptRect("choice0"), remove = promptRect("choice1"), cancel = promptRect("cancel");
        expect([keep.x < remove.x, remove.x < cancel.x]).toEqual([true, true]);
        expect([keep, remove, cancel].every(button => button.y + button.height <= dialog.y + dialog.height - DIALOG_BORDER_ROWS)).toBe(true);
    });
});
