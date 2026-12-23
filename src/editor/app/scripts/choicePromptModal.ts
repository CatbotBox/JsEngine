import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiBox, UiLayout, UiModal} from "@jsengine/engine/ui";
import type {ChoiceOptions} from "../../model/editorPrompts";
import {buttonParts, DIALOG_BUTTON_GAP, primaryButtonParts, rowLayout, textOf, wrappedTextParts} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {CANCEL_TEXT} from "./textPromptModal";
import {UiTreeBuilder} from "./uiTreeBuilder";

export interface ChoicePromptModal {
    readonly modal: Entity;
    readonly cancel: Entity;
    readonly choices: ReadonlyMap<Entity, unknown>;
    readonly primary: Entity;
}

const PROMPT_NAME = "choicePrompt";
const MESSAGE_WIDTH = 48;

export function spawnChoicePromptModal(world: World, options: ChoiceOptions<unknown>): ChoicePromptModal {
    const look = editorAppLookOf(world), tree = new UiTreeBuilder(world, PROMPT_NAME);
    const modal = commandBufferOf(world).createEntity(PROMPT_NAME, [new UiModal()]);
    const dialog = tree.add(modal, "dialog", [new UiBox(), new UiLayout()]);
    tree.add(dialog, "title", [textOf(options.title)]);
    tree.add(dialog, "message", wrappedTextParts(options.message, MESSAGE_WIDTH));
    const buttons = tree.add(dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end", "stretch")]);
    const choices = new Map<Entity, unknown>();
    let primaryOrNone: Entity | undefined;
    for (const [index, choice] of options.choices.entries()) {
        const button = tree.add(buttons, `choice${index}`, choice.primary === true ? primaryButtonParts(choice.label, look) : buttonParts(choice.label));
        choices.set(button, choice.value);
        if (choice.primary === true) primaryOrNone = button;
    }
    const cancel = tree.add(buttons, "cancel", buttonParts(CANCEL_TEXT));
    tree.finish();
    return {modal, cancel, choices, primary: primaryOrNone ?? cancel};
}
