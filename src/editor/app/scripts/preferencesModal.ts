import type {Entity, World} from "@jsengine/engine/core";
import {UiDropdown, UiInteractable} from "@jsengine/engine/ui";
import {CLOSE_TEXT, PREFERENCES_TITLE, SNAP_NOTE, SNAP_WAITING_NOTE, snapStepLabel, UI_SCALE_LABEL} from "../../model/preferencesTexts";
import {SNAP_KINDS, snapStepChoicesOf, snapStepText} from "../../model/snapSteps";
import type {SnapKind, SnapSteps} from "../../model/snapSteps";
import {uiScaleChoiceIndex, uiScaleChoices} from "../../model/uiScaleChoices";
import {buttonParts, DIALOG_BUTTON_GAP, DialogTree, fixedWidth, labeledRow, rowLayout, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";
import {APP_UI_SCALE_NOTE} from "./uiScalePreference";

export interface SnapStepDropdown {
    readonly kind: SnapKind;
    readonly steps: readonly number[];
}

export interface PreferencesModal extends ShownDialog {
    readonly scale: Entity;
    readonly snaps: ReadonlyMap<Entity, SnapStepDropdown>;
    readonly close: Entity;
}

export interface PreferencesShown {
    readonly uiScale: number;
    readonly uiScaleUnavailableReason: string | undefined;
    readonly snapSteps: SnapSteps | undefined;
}

const DIALOG_NAME = "preferences";
const LABEL_WIDTH = 16;
const CHOICE_WIDTH = 17;
const NOTE_WIDTH = 60;

function dropdownOf(options: readonly string[], selected: number): UiDropdown {
    return Object.assign(new UiDropdown(), {options: [...options], selected});
}

function addSnapRows(tree: DialogTree, steps: SnapSteps): Map<Entity, SnapStepDropdown> {
    const snaps = new Map<Entity, SnapStepDropdown>();
    for (const kind of SNAP_KINDS) {
        const choices = snapStepChoicesOf(kind, steps[kind]);
        const dropdown = dropdownOf(choices.map(step => snapStepText({kind, step})), choices.indexOf(steps[kind]));
        snaps.set(labeledRow(tree, tree.dialog, kind, snapStepLabel(kind), LABEL_WIDTH, [dropdown, fixedWidth(CHOICE_WIDTH)]), {kind, steps: choices});
    }
    return snaps;
}

export function spawnPreferencesModal(world: World, shown: PreferencesShown): PreferencesModal {
    const tree = new DialogTree(world, DIALOG_NAME, PREFERENCES_TITLE);
    const unavailable = shown.uiScaleUnavailableReason;
    const scaleChoices = dropdownOf(uiScaleChoices().map(choice => choice.label), uiScaleChoiceIndex(shown.uiScale));
    const scaleInteraction = Object.assign(new UiInteractable(), {disabled: unavailable !== undefined});
    const scale = labeledRow(tree, tree.dialog, "uiScale", UI_SCALE_LABEL, LABEL_WIDTH, [scaleChoices, scaleInteraction, fixedWidth(CHOICE_WIDTH)]);
    tree.add(tree.dialog, "uiScaleNote", wrappedTextParts(unavailable ?? APP_UI_SCALE_NOTE, NOTE_WIDTH, tree.metrics, tree.look.note));
    const steps = shown.snapSteps;
    tree.add(tree.dialog, "snapNote", wrappedTextParts(steps === undefined ? SNAP_WAITING_NOTE : SNAP_NOTE, NOTE_WIDTH, tree.metrics, tree.look.note));
    const snaps = steps === undefined ? new Map<Entity, SnapStepDropdown>() : addSnapRows(tree, steps);
    const buttons = tree.add(tree.dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end")]);
    const close = tree.add(buttons, "close", buttonParts(CLOSE_TEXT));
    tree.finish();
    return {modal: tree.modal, firstFocus: unavailable === undefined ? scale : close, scale, snaps, close};
}
