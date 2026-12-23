import type {Entity} from "@jsengine/engine/core";
import {UiTextField} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {showText} from "./dialogTree";
import type {EditorAppPrompts, PendingTextPrompt} from "./editorAppPrompts";
import {EditorAppPromptSystem} from "./promptSystem";
import {enteredWithKey} from "./textFieldEntry";
import {spawnTextPromptModal} from "./textPromptModal";
import type {TextPromptModal} from "./textPromptModal";

const NO_ANSWER = undefined;

export class EditorAppTextPromptSystem extends EditorAppPromptSystem<string, PendingTextPrompt, TextPromptModal> {
    protected queueOf(prompts: EditorAppPrompts): PendingTextPrompt[] {
        return prompts.pending;
    }

    protected spawn(prompt: PendingTextPrompt): TextPromptModal {
        return spawnTextPromptModal(this.world, prompt.options);
    }

    protected firstFocusOf(modal: TextPromptModal): Entity {
        return modal.field;
    }

    protected follow(prompt: PendingTextPrompt, modal: TextPromptModal, events: UiEvents): void {
        if (enteredWithKey(events, modal.field) || events.clicked(modal.confirm)) this.accept(prompt, modal);
        else if (events.clicked(modal.cancel)) this.close(NO_ANSWER);
    }

    private accept(prompt: PendingTextPrompt, modal: TextPromptModal): void {
        const value = this.entityManager.getComponent<UiTextField>(modal.field, UiTextField)?.text ?? prompt.options.initialValue;
        const problem = prompt.options.validate?.(value);
        if (problem === undefined) this.close(value);
        else showText(this.world, modal.problem, problem);
    }
}
