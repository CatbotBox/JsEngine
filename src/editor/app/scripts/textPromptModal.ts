import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiBox, UiButton, UiLayout, UiModal, UiSize, UiText, UiTextField} from "@jsengine/engine/ui";
import type {TextPromptOptions} from "../../model/editorPrompts";
import {dialogContentWidth, primaryButtonParts} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";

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
const BUTTON_GAP = 2;
const NO_PROBLEM = "";
const SELECTS_ON_FOCUS = true;

function textOf(text: string, foreground: TextColor = TextColor.DEFAULT): UiText {
    const shown = new UiText();
    shown.text = text;
    shown.foreground = foreground;
    return shown;
}

function rowLayout(gap: number): UiLayout {
    const layout = new UiLayout();
    layout.direction = "row";
    layout.justify = "end";
    layout.gap = gap;
    return layout;
}

function fieldOf(initialValue: string): UiTextField {
    const field = new UiTextField();
    field.text = initialValue;
    field.selectOnFocus = SELECTS_ON_FOCUS;
    return field;
}

function fixedWidth(width: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = width;
    return size;
}

function child(buffer: EntityCommandBuffer, name: string, parent: Entity, components: readonly Component[]): Entity {
    return buffer.createEntity(`${PROMPT_NAME}.${name}`, [new Parent(parent), ...components]);
}

export function spawnTextPromptModal(world: World, options: TextPromptOptions): TextPromptModal {
    const buffer = commandBufferOf(world);
    const modal = buffer.createEntity(PROMPT_NAME, [new UiModal()]);
    const dialog = child(buffer, "dialog", modal, [new UiBox(), new UiLayout()]);
    const title = child(buffer, "title", dialog, [textOf(options.title)]);
    const label = child(buffer, "label", dialog, [textOf(options.label)]);
    const look = editorAppLookOf(world);
    const field = child(buffer, "field", dialog, [fieldOf(options.initialValue), fixedWidth(dialogContentWidth(look, FIELD_WIDTH))]);
    const problem = child(buffer, "problem", dialog, [textOf(NO_PROBLEM, look.problem)]);
    const buttons = child(buffer, "buttons", dialog, [rowLayout(BUTTON_GAP)]);
    const cancel = child(buffer, "cancel", buttons, [new UiButton(), textOf(CANCEL_TEXT)]);
    const confirm = child(buffer, "confirm", buttons, primaryButtonParts(options.confirmText, look));
    buffer.addComponents(modal, [new Children(dialog)]);
    buffer.addComponents(dialog, [new Children(title, label, field, problem, buttons)]);
    buffer.addComponents(buttons, [new Children(cancel, confirm)]);
    return {modal, field, problem, confirm, cancel};
}
