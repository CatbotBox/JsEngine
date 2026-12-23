import type {Entity} from "@jsengine/engine/core";
import {UiBindButton, UiBindButtonState, UiButton, UiNumberField, UiPicker, UiPickerItem, UiTextField, UiTooltip} from "@jsengine/engine/ui";
import {inputBindingChoices, inputBindingLabel, inputBindingOf} from "../../model/inputBindingChoices";
import {PAD_AXIS_THRESHOLD_LIMITS, withActionMoved, withActionRenamed, withBinding, withBindingThreshold, withNewAction, withoutAction, withoutBinding} from "../../model/inputMapDraft";
import type {InputActionDraft, InputMapDraft, PadAxisBinding} from "../../model/inputMapDraft";
import {ADD_ACTION_TEXT, ADD_BINDING_PLACEHOLDER, ADD_BINDING_TEXT, BIND_BY_PRESSING_HINT, BIND_BY_PRESSING_PROMPT, BIND_BY_PRESSING_TEXT, NO_ACTIONS_TEXT, STICK_THRESHOLD_HINT, UNKNOWN_PAD_PROMPT} from "../../model/projectSettingsTexts";
import {editorAppLookOf} from "./editorAppLook";
import {buttonParts, columnLayout, DIALOG_ROW_GAP, fixedWidth, rowLayout, textOf} from "./dialogTree";
import type {SettingsPage} from "./settingsPage";
import {numberIn, textIn} from "./widgetValues";

type InputMapChange = (change: (current: InputMapDraft) => InputMapDraft) => void;

const BINDING_CHOICES = inputBindingChoices();
const NAME_WIDTH = 28;
const THRESHOLD_WIDTH = 6;
const THRESHOLD_STEP = 0.05;
const THRESHOLD_DECIMALS = 2;
const MOVE_UP = -1;
const MOVE_DOWN = 1;
const NO_GAP = 0;
const DELETE_TEXT = "Delete";
const REMOVE_MARK = " ×";

function bindingPickerItems(): UiPickerItem[] {
    return BINDING_CHOICES.map(choice => Object.assign(new UiPickerItem(), {label: choice.label, group: choice.group}));
}

function addThreshold(page: SettingsPage, row: Entity, index: number, bindingIndex: number, binding: PadAxisBinding, current: () => InputMapDraft): void {
    const {model, world} = page.context;
    const number = Object.assign(new UiNumberField(), PAD_AXIS_THRESHOLD_LIMITS, {value: binding.threshold, step: THRESHOLD_STEP, decimals: THRESHOLD_DECIMALS});
    const field = page.add(row, `action${index}Threshold${bindingIndex}`, [number, fixedWidth(THRESHOLD_WIDTH), Object.assign(new UiTooltip(), {text: STICK_THRESHOLD_HINT})]);
    page.onChange(field, () => model.setInputMapDraft(withBindingThreshold(current(), index, bindingIndex, numberIn(world, field))));
}

function addBindByPressing(page: SettingsPage, top: Entity, index: number, structural: InputMapChange): void {
    const button = Object.assign(new UiBindButton(), {prompt: BIND_BY_PRESSING_PROMPT, unknownPadPrompt: UNKNOWN_PAD_PROMPT, escapeCancels: false});
    const press = page.add(top, `action${index}Press`, [button, ...buttonParts(BIND_BY_PRESSING_TEXT), Object.assign(new UiTooltip(), {text: BIND_BY_PRESSING_HINT})]);
    page.onChange(press, () => {
        const captured = page.context.world.entityManager.getComponent<UiBindButtonState>(press, UiBindButtonState)?.captured;
        const binding = captured === undefined ? undefined : inputBindingOf(captured);
        if (binding !== undefined) structural(draft => withBinding(draft, index, binding));
    });
}

function addBindings(page: SettingsPage, block: Entity, index: number, action: InputActionDraft, current: () => InputMapDraft, structural: InputMapChange): void {
    const row = page.add(block, `action${index}Bindings`, [rowLayout(DIALOG_ROW_GAP)]);
    action.bindings.forEach((binding, bindingIndex) => {
        const label = inputBindingLabel(binding);
        const chip = page.add(row, `action${index}Binding${bindingIndex}`, [...buttonParts(label + REMOVE_MARK), Object.assign(new UiTooltip(), {text: `Remove ${label} from ${action.name}`})]);
        page.onClick(chip, () => structural(draft => withoutBinding(draft, index, bindingIndex)));
        if (binding.kind === "gamepadAxis") addThreshold(page, row, index, bindingIndex, binding, current);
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
    addBindByPressing(page, top, index, structural);
    page.onClick(page.add(top, `action${index}Up`, buttonParts(glyphs.moveUp)), () => structural(draft => withActionMoved(draft, index, MOVE_UP)));
    page.onClick(page.add(top, `action${index}Down`, buttonParts(glyphs.moveDown)), () => structural(draft => withActionMoved(draft, index, MOVE_DOWN)));
    page.onClick(page.add(top, `action${index}Delete`, buttonParts(DELETE_TEXT)), () => structural(draft => withoutAction(draft, index)));
    addBindings(page, block, index, action, current, structural);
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
