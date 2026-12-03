import type {Entity} from "@jsengine/engine/core";
import {UiButton, UiPicker, UiPickerItem, UiTextField, UiTooltip} from "@jsengine/engine/ui";
import {inputBindingChoices, inputBindingLabel} from "../../model/inputBindingChoices";
import {withActionMoved, withActionRenamed, withBinding, withNewAction, withoutAction, withoutBinding} from "../../model/inputMapDraft";
import type {InputActionDraft, InputMapDraft} from "../../model/inputMapDraft";
import {ADD_ACTION_TEXT, ADD_BINDING_PLACEHOLDER, ADD_BINDING_TEXT, NO_ACTIONS_TEXT} from "../../model/projectSettingsTexts";
import {editorAppLookOf} from "./editorAppLook";
import {buttonParts, columnLayout, DIALOG_ROW_GAP, fixedWidth, rowLayout, textOf} from "./dialogTree";
import type {SettingsPage} from "./settingsPage";
import {textIn} from "./widgetValues";

type InputMapChange = (change: (current: InputMapDraft) => InputMapDraft) => void;

const BINDING_CHOICES = inputBindingChoices();
const NAME_WIDTH = 28;
const MOVE_UP = -1;
const MOVE_DOWN = 1;
const NO_GAP = 0;
const DELETE_TEXT = "Delete";
const REMOVE_MARK = " ×";

function bindingPickerItems(): UiPickerItem[] {
    return BINDING_CHOICES.map(choice => Object.assign(new UiPickerItem(), {label: choice.label, group: choice.group}));
}

function addBindings(page: SettingsPage, block: Entity, index: number, action: InputActionDraft, structural: InputMapChange): void {
    const row = page.add(block, `action${index}Bindings`, [rowLayout(DIALOG_ROW_GAP)]);
    action.bindings.forEach((binding, bindingIndex) => {
        const label = inputBindingLabel(binding);
        const chip = page.add(row, `action${index}Binding${bindingIndex}`, [...buttonParts(label + REMOVE_MARK), Object.assign(new UiTooltip(), {text: `Remove ${label} from ${action.name}`})]);
        page.onClick(chip, () => structural(current => withoutBinding(current, index, bindingIndex)));
    });
}

function addAction(page: SettingsPage, root: Entity, index: number, action: InputActionDraft, current: () => InputMapDraft, structural: InputMapChange): void {
    const {model, world} = page.context, glyphs = editorAppLookOf(world).glyphs;
    const block = page.add(root, `action${index}`, [columnLayout(NO_GAP)]);
    const top = page.add(block, `action${index}Top`, [rowLayout(DIALOG_ROW_GAP)]);
    const name = page.add(top, `action${index}Name`, [Object.assign(new UiTextField(), {text: action.name}), fixedWidth(NAME_WIDTH)]);
    page.onChange(name, () => model.setInputMapDraft(withActionRenamed(current(), index, textIn(world, name))));
    const picker = Object.assign(new UiPicker(), {items: bindingPickerItems(), placeholder: ADD_BINDING_PLACEHOLDER});
    const add = page.add(top, `action${index}Add`, [picker, new UiButton(), textOf(ADD_BINDING_TEXT)]);
    page.onPick(add, choice => {
        const chosen = BINDING_CHOICES[choice];
        if (chosen !== undefined) structural(draft => withBinding(draft, index, chosen.binding));
    });
    page.onClick(page.add(top, `action${index}Up`, buttonParts(glyphs.moveUp)), () => structural(draft => withActionMoved(draft, index, MOVE_UP)));
    page.onClick(page.add(top, `action${index}Down`, buttonParts(glyphs.moveDown)), () => structural(draft => withActionMoved(draft, index, MOVE_DOWN)));
    page.onClick(page.add(top, `action${index}Delete`, buttonParts(DELETE_TEXT)), () => structural(draft => withoutAction(draft, index)));
    addBindings(page, block, index, action, structural);
    page.problemSlot(block, `action${index}Problems`, () => model.inputMapProblems().get(index));
}

export function addInputMapActions(page: SettingsPage, root: Entity, path: string, shown: InputMapDraft): void {
    const {model} = page.context;
    const current = (): InputMapDraft => model.inputMap.kind === "loaded" ? model.inputMap.draft : shown;
    const structural: InputMapChange = change => {
        model.setInputMapDraft(change(current()));
        page.context.rebuild();
    };
    const header = page.add(root, "header", [rowLayout(DIALOG_ROW_GAP)]);
    page.add(header, "path", [textOf(path, page.look.note)]);
    page.onClick(page.add(header, "addAction", buttonParts(ADD_ACTION_TEXT)), () => structural(draft => withNewAction(draft)));
    if (shown.actions.length === 0) page.note(root, "empty", NO_ACTIONS_TEXT);
    shown.actions.forEach((action, index) => addAction(page, root, index, action, current, structural));
}
