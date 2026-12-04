import type {Entity} from "@jsengine/engine/core";
import type {UiEvents} from "@jsengine/engine/ui";
import {spawnChoicePromptModal} from "./choicePromptModal";
import type {ChoicePromptModal} from "./choicePromptModal";
import type {EditorAppPrompts, PendingChoicePrompt} from "./editorAppPrompts";
import {EditorAppPromptSystem} from "./promptSystem";

const NO_ANSWER = undefined;

export class EditorAppChoicePromptSystem extends EditorAppPromptSystem<unknown, PendingChoicePrompt, ChoicePromptModal> {
    protected queueOf(prompts: EditorAppPrompts): PendingChoicePrompt[] {
        return prompts.pendingChoices;
    }

    protected spawn(prompt: PendingChoicePrompt): ChoicePromptModal {
        return spawnChoicePromptModal(this.world, prompt.options);
    }

    protected firstFocusOf(modal: ChoicePromptModal): Entity {
        return modal.primary;
    }

    protected follow(_prompt: PendingChoicePrompt, modal: ChoicePromptModal, events: UiEvents): void {
        if (events.clicked(modal.cancel)) {
            this.close(NO_ANSWER);
            return;
        }
        for (const [button, value] of modal.choices) {
            if (!events.clicked(button)) continue;
            this.close(value);
            return;
        }
    }
}
