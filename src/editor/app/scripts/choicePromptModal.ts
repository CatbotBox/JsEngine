import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiBox, UiButton, UiLayout, UiModal, UiText} from "@jsengine/engine/ui";
import type {ChoiceOptions} from "../../model/editorPrompts";
import {primaryButtonParts, wrappedTextParts} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {CANCEL_TEXT} from "./textPromptModal";

export interface ChoicePromptModal {
    readonly modal: Entity;
    readonly cancel: Entity;
    readonly choices: ReadonlyMap<Entity, unknown>;
    readonly primary: Entity;
}

const PROMPT_NAME = "choicePrompt";
const MESSAGE_WIDTH = 48;
const BUTTON_GAP = 2;

function textOf(text: string): UiText {
    return Object.assign(new UiText(), {text});
}

function child(buffer: EntityCommandBuffer, name: string, parent: Entity, components: readonly Component[]): Entity {
    return buffer.createEntity(`${PROMPT_NAME}.${name}`, [new Parent(parent), ...components]);
}

export function spawnChoicePromptModal(world: World, options: ChoiceOptions<unknown>): ChoicePromptModal {
    const buffer = commandBufferOf(world), look = editorAppLookOf(world);
    const modal = buffer.createEntity(PROMPT_NAME, [new UiModal()]);
    const dialog = child(buffer, "dialog", modal, [new UiBox(), new UiLayout()]);
    const title = child(buffer, "title", dialog, [textOf(options.title)]);
    const message = child(buffer, "message", dialog, wrappedTextParts(options.message, MESSAGE_WIDTH));
    const buttons = child(buffer, "buttons", dialog, [Object.assign(new UiLayout(), {direction: "row", justify: "end", gap: BUTTON_GAP})]);
    const cancel = child(buffer, "cancel", buttons, [new UiButton(), textOf(CANCEL_TEXT)]);
    const choices = new Map<Entity, unknown>();
    let primary = cancel;
    for (const [index, choice] of options.choices.entries()) {
        const button = child(buffer, `choice${index}`, buttons, choice.primary === true ? primaryButtonParts(choice.label, look) : [new UiButton(), textOf(choice.label)]);
        choices.set(button, choice.value);
        if (choice.primary === true) primary = button;
    }
    buffer.addComponents(modal, [new Children(dialog)]);
    buffer.addComponents(dialog, [new Children(title, message, buttons)]);
    buffer.addComponents(buttons, [new Children(cancel, ...choices.keys())]);
    return {modal, cancel, choices, primary};
}
