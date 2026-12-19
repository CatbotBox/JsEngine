import type {Entity, World} from "@jsengine/engine/core";
import {UiButton, UiModal, UiTextField, UiTooltip} from "@jsengine/engine/ui";
import {NEW_PROJECT_BUTTON_TEXT} from "../../model/newProjectForm";
import {MAX_RECENT_PROJECTS} from "../../model/recentProjects";
import {buttonParts, columnLayout, DIALOG_ROW_GAP, DialogTree, fixedWidth, NO_TEXT, rowLayout, textOf, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";

export interface RecentProjectSlot {
    readonly row: Entity;
    readonly open: Entity;
    readonly path: Entity;
    readonly forget: Entity;
}

export interface StartScreenModal extends ShownDialog {
    readonly noRecent: Entity;
    readonly slots: readonly RecentProjectSlot[];
    readonly folder: Entity;
    readonly openFolder: Entity;
    readonly newProject: Entity;
    readonly busy: Entity;
    readonly problem: Entity;
    readonly pairing: Entity;
    readonly pairingCode: Entity;
    readonly pair: Entity;
}

export const START_SCREEN_TITLE = "JsEngine editor";
export const RECENT_PROJECTS_HEADING = "Recent projects";
export const NO_RECENT_PROJECTS_TEXT = "No recent projects yet.";
export const OPEN_FOLDER_HEADING = "Open a project folder";
export const OPEN_FOLDER_TEXT = "Open";
export const FOLDER_PLACEHOLDER = "Folder path, relative to the repo root or absolute";
export const NO_FOLDER_DIALOG_NOTE = "The editor app has no native folder dialog (a host capability it lacks): type the folder's path.";
export const FORGET_TEXT = "×";
export const FORGET_TOOLTIP = "Remove from the list";
export const PAIRING_HEADING = "Pair with the sharing editor";
export const PAIR_TEXT = "Pair";
export const PAIRING_CODE_PLACEHOLDER = "Pairing code";

const DIALOG_NAME = "startScreen";
const NAME_WIDTH = 24;
const PATH_WIDTH = 44;
const FIELD_WIDTH = 50;
const PAIRING_CODE_WIDTH = 24;
export const START_SCREEN_TEXT_WIDTH = 72;
const STAYS_OPEN_ON_ESCAPE = false;

function recentSlot(tree: DialogTree, index: number): RecentProjectSlot {
    const row = tree.add(tree.dialog, `recent${index}`, [rowLayout(DIALOG_ROW_GAP)]);
    const open = tree.add(row, `recent${index}Open`, [new UiButton(), textOf(NO_TEXT), fixedWidth(NAME_WIDTH)]);
    const path = tree.add(row, `recent${index}Path`, [textOf(NO_TEXT, tree.look.note), fixedWidth(PATH_WIDTH)]);
    const forget = tree.add(row, `recent${index}Forget`, [...buttonParts(FORGET_TEXT), Object.assign(new UiTooltip(), {text: FORGET_TOOLTIP})]);
    return {row, open, path, forget};
}

export function spawnStartScreenModal(world: World): StartScreenModal {
    const tree = new DialogTree(world, DIALOG_NAME, START_SCREEN_TITLE, Object.assign(new UiModal(), {dismissOnEscape: STAYS_OPEN_ON_ESCAPE}));
    const pairing = tree.add(tree.dialog, "pairing", [columnLayout(DIALOG_ROW_GAP)]);
    tree.add(pairing, "pairingHeading", [textOf(PAIRING_HEADING)]);
    const pairingRow = tree.add(pairing, "pairingRow", [rowLayout(DIALOG_ROW_GAP)]);
    const pairingCode = tree.add(pairingRow, "pairingCode", [Object.assign(new UiTextField(), {placeholder: PAIRING_CODE_PLACEHOLDER}), fixedWidth(PAIRING_CODE_WIDTH)]);
    const pair = tree.add(pairingRow, "pair", buttonParts(PAIR_TEXT));
    tree.add(tree.dialog, "recentHeading", [textOf(RECENT_PROJECTS_HEADING)]);
    const noRecent = tree.add(tree.dialog, "noRecent", [textOf(NO_RECENT_PROJECTS_TEXT, tree.look.note)]);
    const slots = Array.from({length: MAX_RECENT_PROJECTS}, (_, index) => recentSlot(tree, index));
    tree.add(tree.dialog, "openHeading", [textOf(OPEN_FOLDER_HEADING)]);
    const openRow = tree.add(tree.dialog, "openRow", [rowLayout(DIALOG_ROW_GAP)]);
    const folder = tree.add(openRow, "folder", [Object.assign(new UiTextField(), {placeholder: FOLDER_PLACEHOLDER}), fixedWidth(FIELD_WIDTH)]);
    const openFolder = tree.add(openRow, "openFolder", buttonParts(OPEN_FOLDER_TEXT));
    const newProject = tree.add(openRow, "newProject", buttonParts(NEW_PROJECT_BUTTON_TEXT));
    tree.add(tree.dialog, "note", wrappedTextParts(NO_FOLDER_DIALOG_NOTE, START_SCREEN_TEXT_WIDTH, tree.look.note));
    const busy = tree.add(tree.dialog, "busy", wrappedTextParts(NO_TEXT, START_SCREEN_TEXT_WIDTH, tree.look.note));
    const problem = tree.add(tree.dialog, "problem", wrappedTextParts(NO_TEXT, START_SCREEN_TEXT_WIDTH, tree.look.problem));
    tree.finish();
    return {modal: tree.modal, firstFocus: folder, noRecent, slots, folder, openFolder, newProject, busy, problem, pairing, pairingCode, pair};
}
