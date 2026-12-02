import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {UiModal, UiText, UiTextField} from "@jsengine/engine/ui";
import type {TextPromptOptions} from "../../model/editorPrompts";
import {CHOICE_PROMPT_UNAVAILABLE, SAVE_PATH_PROMPT_UNAVAILABLE} from "./editorAppPrompts";
import {HierarchyTestWorld} from "./hierarchyTestHarness";
import {CANCEL_TEXT} from "./textPromptModal";

const SUFFIX = ".asset.json";
const SUFFIX_PROBLEM = `The path must end in ${SUFFIX}`;
const NOT_REPEATED = false;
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

    test("save-path and choice prompts are not drawn in the app yet and reject saying so", async () => {
        const prompts = app.project.prompts;
        const savePath = await prompts.askForSavePath({title: "Save", folders: [], folder: "", name: "a", extension: SUFFIX, rootLabel: "root", confirmText: "Save"}).catch((error: Error) => error.message);
        const choice = await prompts.askForChoice({title: "Unsaved", message: "Save?", choices: []}).catch((error: Error) => error.message);
        expect([savePath, choice]).toEqual([SAVE_PATH_PROMPT_UNAVAILABLE, CHOICE_PROMPT_UNAVAILABLE]);
    });
});
