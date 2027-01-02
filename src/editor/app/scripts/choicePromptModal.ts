import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {oneLineText, shortText} from "@jsengine/engine/project";
import {UiBox, UiLayout, UiModal, UiScroll} from "@jsengine/engine/ui";
import type {ChoiceList, ChoiceOptions} from "../../model/editorPrompts";
import {buttonParts, columnLayout, DIALOG_BUTTON_GAP, fixedSize, primaryButtonParts, rowLayout, textOf, wrappedTextParts} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {CANCEL_TEXT} from "./textPromptModal";
import {UiTreeBuilder} from "./uiTreeBuilder";

export interface ChoicePromptModal {
    readonly modal: Entity;
    readonly cancel: Entity;
    readonly choices: ReadonlyMap<Entity, unknown>;
    readonly primary: Entity;
}

const PROMPT_NAME = "choicePrompt";
const NO_GAP = 0;
const MESSAGE_WIDTH = 48;
const LIST_WIDTH = 64;
const SCROLLBAR_WIDTH = 1;
const MAX_LIST_HEIGHT = 8;
const LINE_BREAK = "\n";
const MAX_TITLE_CHARACTERS = 120;
const MAX_MESSAGE_CHARACTERS = 1200;
const MAX_MESSAGE_LINES = 16;

function addList(tree: UiTreeBuilder, dialog: Entity, list: ChoiceList, look: EditorAppLook): void {
    tree.add(dialog, "listHeading", wrappedTextParts(list.heading, LIST_WIDTH));
    const scroll = tree.add(dialog, "list", [new UiScroll(), columnLayout(NO_GAP), fixedSize(LIST_WIDTH, Math.min(list.lines.length, MAX_LIST_HEIGHT))]);
    tree.add(scroll, "listLines", wrappedTextParts(list.lines.join(LINE_BREAK), LIST_WIDTH - SCROLLBAR_WIDTH, look.note));
}

export function spawnChoicePromptModal(world: World, options: ChoiceOptions<unknown>): ChoicePromptModal {
    const look = editorAppLookOf(world), tree = new UiTreeBuilder(world, PROMPT_NAME);
    const modal = commandBufferOf(world).createEntity(PROMPT_NAME, [new UiModal()]);
    const dialog = tree.add(modal, "dialog", [new UiBox(), new UiLayout()]);
    tree.add(dialog, "title", [textOf(oneLineText(options.title, MAX_TITLE_CHARACTERS))]);
    tree.add(dialog, "message", wrappedTextParts(shortText(options.message, MAX_MESSAGE_CHARACTERS, MAX_MESSAGE_LINES), MESSAGE_WIDTH));
    if (options.list !== undefined) addList(tree, dialog, options.list, look);
    const buttons = tree.add(dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end", "stretch")]);
    const choices = new Map<Entity, unknown>();
    let primaryOrNone: Entity | undefined;
    for (const [index, choice] of options.choices.entries()) {
        const button = tree.add(buttons, `choice${index}`, choice.primary === true ? primaryButtonParts(choice.label, look) : buttonParts(choice.label));
        choices.set(button, choice.value);
        if (choice.primary === true) primaryOrNone = button;
    }
    const cancel = tree.add(buttons, "cancel", buttonParts(options.dismissText ?? CANCEL_TEXT));
    tree.finish();
    return {modal, cancel, choices, primary: primaryOrNone ?? cancel};
}
