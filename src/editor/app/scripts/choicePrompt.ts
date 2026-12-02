import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {closeUiModal, KEYBOARD_FOCUS, UiEvents, UiFocus, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {spawnChoicePromptModal} from "./choicePromptModal";
import type {ChoicePromptModal} from "./choicePromptModal";
import {EditorAppProject} from "./editorAppProject";
import type {PendingChoicePrompt} from "./editorAppPrompts";

interface OpenChoicePrompt {
    readonly prompt: PendingChoicePrompt;
    readonly modal: ChoicePromptModal;
    spawned: boolean;
}

const NO_ANSWER = undefined;

export class EditorAppChoicePromptSystem extends System {
    private _open: OpenChoicePrompt | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const open = this._open;
        if (open !== undefined) {
            this.follow(open);
            return;
        }
        const next = this.world.resources.getOrCreate(EditorAppProject).prompts.pendingChoices.shift();
        if (next !== undefined) this._open = {prompt: next, modal: spawnChoicePromptModal(this.world, next.options), spawned: false};
    }

    protected override onDestroy(): void {
        this._open?.prompt.answer(NO_ANSWER);
        this._open = undefined;
        const pending = this.world.resources.tryGet(EditorAppProject)?.prompts.pendingChoices ?? [];
        for (const prompt of pending.splice(0)) prompt.answer(NO_ANSWER);
    }

    private follow(open: OpenChoicePrompt): void {
        const {modal, cancel, choices, primary} = open.modal;
        const exists = this.entityManager.exists(modal);
        if (exists && !open.spawned) this.world.resources.getOrCreate(UiFocus).focus(primary, KEYBOARD_FOCUS);
        if (exists) open.spawned = true;
        else if (open.spawned) {
            this.settle(NO_ANSWER);
            return;
        }
        const events = this.world.resources.tryGet(UiEvents);
        if (!exists || events === undefined) return;
        if (events.clicked(cancel)) {
            this.close(open, NO_ANSWER);
            return;
        }
        for (const [button, value] of choices) {
            if (!events.clicked(button)) continue;
            this.close(open, value);
            return;
        }
    }

    private close(open: OpenChoicePrompt, value: unknown): void {
        closeUiModal(this.world, open.modal.modal, WITHOUT_CANCEL);
        this.settle(value);
    }

    private settle(value: unknown): void {
        const open = this._open;
        this._open = undefined;
        open?.prompt.answer(value);
    }
}
