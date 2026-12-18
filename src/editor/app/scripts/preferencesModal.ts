import type {Entity, World} from "@jsengine/engine/core";
import {UiDropdown, UiInteractable, UiTextField} from "@jsengine/engine/ui";
import {MAX_DISPLAY_NAME_LENGTH} from "../../project/collabProtocol";
import {displayNameText} from "../../model/displayName";
import {FILE_ICONS_BUTTON_TEXT} from "../../model/fileTypeIconTexts";
import {
    CLOSE_TEXT,
    DISPLAY_NAME_LABEL,
    DISPLAY_NAME_NOTE,
    DISPLAY_NAME_PLACEHOLDER,
    PREFERENCES_TITLE,
    SNAP_NOTE,
    SNAP_WAITING_NOTE,
    snapStepLabel,
    UI_SCALE_LABEL,
} from "../../model/preferencesTexts";
import {SNAP_KINDS, snapStepChoicesOf, snapStepText} from "../../model/snapSteps";
import type {SnapKind, SnapSteps} from "../../model/snapSteps";
import {uiScaleChoiceIndex, uiScaleChoices} from "../../model/uiScaleChoices";
import {buttonParts, DIALOG_BUTTON_GAP, DialogTree, primaryButtonParts, rowLayout, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";
import {APP_UI_SCALE_NOTE} from "./uiScalePreference";

export interface SnapStepDropdown {
    readonly kind: SnapKind;
    readonly steps: readonly number[];
}

export interface PreferencesModal extends ShownDialog {
    readonly scale: Entity;
    readonly displayName: Entity;
    readonly fileIcons: Entity;
    readonly snaps: ReadonlyMap<Entity, SnapStepDropdown>;
    readonly close: Entity;
}

export interface PreferencesShown {
    readonly uiScale: number;
    readonly uiScaleUnavailableReason: string | undefined;
    readonly displayName: string | null;
    readonly snapSteps: SnapSteps | undefined;
}

const DIALOG_NAME = "preferences";
const FIELD_WIDTHS = {label: 16, control: 17};
const NOTE_WIDTH = 60;

function dropdownOf(options: readonly string[], selected: number): UiDropdown {
    return Object.assign(new UiDropdown(), {options: [...options], selected});
}

function addSnapRows(tree: DialogTree, steps: SnapSteps): Map<Entity, SnapStepDropdown> {
    const snaps = new Map<Entity, SnapStepDropdown>();
    for (const kind of SNAP_KINDS) {
        const choices = snapStepChoicesOf(kind, steps[kind]);
        const dropdown = dropdownOf(choices.map(step => snapStepText({kind, step})), choices.indexOf(steps[kind]));
        snaps.set(tree.field(tree.dialog, kind, snapStepLabel(kind), FIELD_WIDTHS, [dropdown]), {kind, steps: choices});
    }
    return snaps;
}

export function spawnPreferencesModal(world: World, shown: PreferencesShown): PreferencesModal {
    const tree = new DialogTree(world, DIALOG_NAME, PREFERENCES_TITLE);
    const unavailable = shown.uiScaleUnavailableReason;
    const scaleChoices = dropdownOf(uiScaleChoices().map(choice => choice.label), uiScaleChoiceIndex(shown.uiScale));
    const scaleInteraction = Object.assign(new UiInteractable(), {disabled: unavailable !== undefined});
    const scale = tree.field(tree.dialog, "uiScale", UI_SCALE_LABEL, FIELD_WIDTHS, [scaleChoices, scaleInteraction]);
    const noteWidth = tree.contentWidth(NOTE_WIDTH);
    tree.add(tree.dialog, "uiScaleNote", wrappedTextParts(unavailable ?? APP_UI_SCALE_NOTE, noteWidth, tree.look.note));
    const nameField = Object.assign(new UiTextField(), {text: displayNameText(shown.displayName), placeholder: DISPLAY_NAME_PLACEHOLDER, maxLength: MAX_DISPLAY_NAME_LENGTH});
    const displayName = tree.field(tree.dialog, "displayName", DISPLAY_NAME_LABEL, FIELD_WIDTHS, [nameField]);
    tree.add(tree.dialog, "displayNameNote", wrappedTextParts(DISPLAY_NAME_NOTE, noteWidth, tree.look.note));
    const fileIcons = tree.add(tree.dialog, "fileIcons", buttonParts(FILE_ICONS_BUTTON_TEXT));
    const steps = shown.snapSteps;
    tree.add(tree.dialog, "snapNote", wrappedTextParts(steps === undefined ? SNAP_WAITING_NOTE : SNAP_NOTE, noteWidth, tree.look.note));
    const snaps = steps === undefined ? new Map<Entity, SnapStepDropdown>() : addSnapRows(tree, steps);
    const buttons = tree.add(tree.dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end")]);
    const close = tree.add(buttons, "close", primaryButtonParts(CLOSE_TEXT, tree.look));
    tree.finish();
    return {modal: tree.modal, firstFocus: unavailable === undefined ? scale : close, scale, displayName, fileIcons, snaps, close};
}
