import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {closeUiModal, KEYBOARD_FOCUS, UiEvents, UiFocus, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {EditorAppProject} from "./editorAppProject";
import type {EditorAppPrompts} from "./editorAppPrompts";

export interface AnsweredPrompt<Answer> {
    answer(value: Answer | undefined): void;
}

export interface PromptModal {
    readonly modal: Entity;
}

interface OpenPrompt<Prompt, Modal> {
    readonly prompt: Prompt;
    readonly modal: Modal;
    spawned: boolean;
}

const NO_ANSWER = undefined;

export abstract class EditorAppPromptSystem<Answer, Prompt extends AnsweredPrompt<Answer>, Modal extends PromptModal> extends System {
    private _open: OpenPrompt<Prompt, Modal> | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const open = this._open;
        if (open !== undefined) {
            this.followOpen(open);
            return;
        }
        const next = this.queueOf(this.world.resources.getOrCreate(EditorAppProject).prompts).shift();
        if (next !== undefined) this._open = {prompt: next, modal: this.spawn(next), spawned: false};
    }

    protected override onDestroy(): void {
        this._open?.prompt.answer(NO_ANSWER);
        this._open = undefined;
        const prompts = this.world.resources.tryGet(EditorAppProject)?.prompts;
        if (prompts !== undefined) for (const prompt of this.queueOf(prompts).splice(0)) prompt.answer(NO_ANSWER);
    }

    protected close(value: Answer | undefined): void {
        const open = this._open;
        if (open === undefined) return;
        closeUiModal(this.world, open.modal.modal, WITHOUT_CANCEL);
        this.settle(value);
    }

    protected abstract queueOf(prompts: EditorAppPrompts): Prompt[];

    protected abstract spawn(prompt: Prompt): Modal;

    protected abstract firstFocusOf(modal: Modal): Entity;

    protected abstract follow(prompt: Prompt, modal: Modal, events: UiEvents): void;

    private followOpen(open: OpenPrompt<Prompt, Modal>): void {
        const modal = open.modal.modal;
        const exists = this.entityManager.exists(modal);
        if (exists && !open.spawned) this.world.resources.getOrCreate(UiFocus).focus(this.firstFocusOf(open.modal), KEYBOARD_FOCUS);
        if (exists) open.spawned = true;
        else if (open.spawned) {
            this.settle(NO_ANSWER);
            return;
        }
        const events = this.world.resources.tryGet(UiEvents);
        if (!exists || events === undefined) return;
        this.follow(open.prompt, open.modal, events);
        if (this._open === open && events.of("cancel").some(event => event.target === modal)) this.settle(NO_ANSWER);
    }

    private settle(value: Answer | undefined): void {
        const open = this._open;
        this._open = undefined;
        open?.prompt.answer(value);
    }
}
