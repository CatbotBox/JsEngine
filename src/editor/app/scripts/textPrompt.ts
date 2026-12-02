import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {closeUiModal, KEYBOARD_FOCUS, UiEvents, UiFocus, UiText, UiTextField, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {EditorAppProject} from "./editorAppProject";
import type {PendingTextPrompt} from "./editorAppPrompts";
import {spawnTextPromptModal} from "./textPromptModal";
import type {TextPromptModal} from "./textPromptModal";

interface OpenTextPrompt {
    readonly prompt: PendingTextPrompt;
    readonly modal: TextPromptModal;
    spawned: boolean;
}

const NO_ANSWER = undefined;

function firedOn(events: UiEvents, type: "submit" | "cancel", target: Entity): boolean {
    return events.of(type).some(event => event.target === target);
}

export class EditorAppTextPromptSystem extends System {
    private _open: OpenTextPrompt | undefined;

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
        const next = this.world.resources.getOrCreate(EditorAppProject).prompts.pending.shift();
        if (next !== undefined) this._open = {prompt: next, modal: spawnTextPromptModal(this.world, next.options), spawned: false};
    }

    protected override onDestroy(): void {
        this._open?.prompt.answer(NO_ANSWER);
        this._open = undefined;
        const pending = this.world.resources.tryGet(EditorAppProject)?.prompts.pending ?? [];
        for (const prompt of pending.splice(0)) prompt.answer(NO_ANSWER);
    }

    private follow(open: OpenTextPrompt): void {
        const {modal, field, confirm, cancel} = open.modal;
        const exists = this.entityManager.exists(modal);
        if (exists && !open.spawned) this.world.resources.getOrCreate(UiFocus).focus(field, KEYBOARD_FOCUS);
        if (exists) open.spawned = true;
        else if (open.spawned) {
            this.settle(NO_ANSWER);
            return;
        }
        const events = this.world.resources.tryGet(UiEvents);
        if (!exists || events === undefined) return;
        if (firedOn(events, "submit", field) || events.clicked(confirm)) this.accept(open);
        else if (events.clicked(cancel)) this.close(open, NO_ANSWER);
        else if (firedOn(events, "cancel", modal)) this.settle(NO_ANSWER);
    }

    private accept(open: OpenTextPrompt): void {
        const value = this.entityManager.getComponent<UiTextField>(open.modal.field, UiTextField)?.text ?? open.prompt.options.initialValue;
        const problem = open.prompt.options.validate?.(value);
        if (problem === undefined) {
            this.close(open, value);
            return;
        }
        const shown = this.entityManager.getComponent<UiText>(open.modal.problem, UiText);
        if (shown !== undefined && shown.text !== problem) shown.text = problem;
    }

    private close(open: OpenTextPrompt, value: string | undefined): void {
        closeUiModal(this.world, open.modal.modal, WITHOUT_CANCEL);
        this.settle(value);
    }

    private settle(value: string | undefined): void {
        const open = this._open;
        this._open = undefined;
        open?.prompt.answer(value);
    }
}
