import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiBox, UiLayout, UiModal, UiTextField} from "@jsengine/engine/ui";
import type {TextPromptOptions} from "../../model/editorPrompts";
import {buttonParts, DIALOG_BUTTON_GAP, dialogContentWidth, fixedWidth, NO_TEXT, primaryButtonParts, rowLayout, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {UiTreeBuilder} from "./uiTreeBuilder";

export interface TextPromptModal {
    readonly modal: Entity;
    readonly field: Entity;
    readonly problem: Entity;
    readonly confirm: Entity;
    readonly cancel: Entity;
}

export const CANCEL_TEXT = "Cancel";

const PROMPT_NAME = "textPrompt";
const FIELD_WIDTH = 40;
const SELECTS_ON_FOCUS = true;

export function spawnTextPromptModal(world: World, options: TextPromptOptions): TextPromptModal {
    const look = editorAppLookOf(world), tree = new UiTreeBuilder(world, PROMPT_NAME);
    const modal = commandBufferOf(world).createEntity(PROMPT_NAME, [new UiModal()]);
    const dialog = tree.add(modal, "dialog", [new UiBox(), new UiLayout()]);
    tree.add(dialog, "title", [textOf(options.title)]);
    tree.add(dialog, "label", [textOf(options.label)]);
    const text = Object.assign(new UiTextField(), {text: options.initialValue, selectOnFocus: SELECTS_ON_FOCUS});
    const field = tree.add(dialog, "field", [text, fixedWidth(dialogContentWidth(look, FIELD_WIDTH))]);
    const problem = tree.add(dialog, "problem", [textOf(NO_TEXT, look.problem)]);
    const buttons = tree.add(dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end", "stretch")]);
    const cancel = tree.add(buttons, "cancel", buttonParts(CANCEL_TEXT));
    const confirm = tree.add(buttons, "confirm", primaryButtonParts(options.confirmText, look));
    tree.finish();
    return {modal, field, problem, confirm, cancel};
}
