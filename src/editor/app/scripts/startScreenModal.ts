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

export interface ExampleProjectSlot {
    readonly row: Entity;
    readonly open: Entity;
    readonly description: Entity;
}

export interface StartScreenModal extends ShownDialog {
    readonly noRecent: Entity;
    readonly slots: readonly RecentProjectSlot[];
    readonly folder: Entity;
    readonly browse: Entity;
    readonly openFolder: Entity;
    readonly newProject: Entity;
    readonly busy: Entity;
    readonly problem: Entity;
    readonly projects: Entity;
    readonly examples: Entity;
    readonly exampleSlots: readonly ExampleProjectSlot[];
    readonly onPhone: Entity;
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
export const BROWSE_TEXT = "Browse…";
export const FORGET_TEXT = "×";
export const FORGET_TOOLTIP = "Remove from the list";
export const PAIRING_HEADING = "Pair with the sharing editor";
export const PAIR_TEXT = "Pair";
export const PAIRING_CODE_PLACEHOLDER = "Pairing code";

export const EXAMPLES_HEADING = "Open an example";
export const NOTHING_KEPT_TEXT = "Try things out: you can change and play these games here. Nothing is kept yet, so your changes are gone when you close or reload this page.";
export const BEST_ON_COMPUTER_TEXT = "Best on a computer: the editor needs a bigger screen and a keyboard.";
export const MAX_EXAMPLE_PROJECTS = 6;

const DIALOG_NAME = "startScreen";
const NAME_WIDTH = 24;
const FIELD_WIDTH = 50;
const NO_GAP = 0;
const EXAMPLE_NAME_WIDTH = 30;
const EXAMPLES_TEXT_WIDTH = 40;
const PAIRING_CODE_WIDTH = 24;
export const RECENT_PATH_WIDTH = 44;
export const START_SCREEN_TEXT_WIDTH = 72;
const STAYS_OPEN_ON_ESCAPE = false;

function recentSlot(tree: DialogTree, parent: Entity, index: number): RecentProjectSlot {
    const row = tree.add(parent, `recent${index}`, [rowLayout(DIALOG_ROW_GAP)]);
    const open = tree.add(row, `recent${index}Open`, [new UiButton(), textOf(NO_TEXT), fixedWidth(NAME_WIDTH)]);
    const path = tree.add(row, `recent${index}Path`, [textOf(NO_TEXT, tree.look.note), fixedWidth(RECENT_PATH_WIDTH)]);
    const forget = tree.add(row, `recent${index}Forget`, [...buttonParts(FORGET_TEXT), Object.assign(new UiTooltip(), {text: FORGET_TOOLTIP})]);
    return {row, open, path, forget};
}

function exampleSlot(tree: DialogTree, parent: Entity, index: number): ExampleProjectSlot {
    const row = tree.add(parent, `example${index}`, [columnLayout(NO_GAP)]);
    const open = tree.add(row, `example${index}Open`, [new UiButton(), textOf(NO_TEXT), fixedWidth(EXAMPLE_NAME_WIDTH)]);
    const description = tree.add(row, `example${index}Description`, [textOf(NO_TEXT, tree.look.note)]);
    return {row, open, description};
}

export function spawnStartScreenModal(world: World): StartScreenModal {
    const tree = new DialogTree(world, DIALOG_NAME, START_SCREEN_TITLE, Object.assign(new UiModal(), {dismissOnEscape: STAYS_OPEN_ON_ESCAPE}));
    const pairing = tree.add(tree.dialog, "pairing", [columnLayout(DIALOG_ROW_GAP)]);
    tree.add(pairing, "pairingHeading", [textOf(PAIRING_HEADING)]);
    const pairingRow = tree.add(pairing, "pairingRow", [rowLayout(DIALOG_ROW_GAP)]);
    const pairingCode = tree.add(pairingRow, "pairingCode", [Object.assign(new UiTextField(), {placeholder: PAIRING_CODE_PLACEHOLDER}), fixedWidth(PAIRING_CODE_WIDTH)]);
    const pair = tree.add(pairingRow, "pair", buttonParts(PAIR_TEXT));
    const projects = tree.add(tree.dialog, "projects", [columnLayout(DIALOG_ROW_GAP)]);
    tree.add(projects, "recentHeading", [textOf(RECENT_PROJECTS_HEADING)]);
    const noRecent = tree.add(projects, "noRecent", [textOf(NO_RECENT_PROJECTS_TEXT, tree.look.note)]);
    const slots = Array.from({length: MAX_RECENT_PROJECTS}, (_, index) => recentSlot(tree, projects, index));
    tree.add(projects, "openHeading", [textOf(OPEN_FOLDER_HEADING)]);
    const openRow = tree.add(projects, "openRow", [rowLayout(DIALOG_ROW_GAP)]);
    const folder = tree.add(openRow, "folder", [Object.assign(new UiTextField(), {placeholder: FOLDER_PLACEHOLDER}), fixedWidth(FIELD_WIDTH)]);
    const browse = tree.add(openRow, "browse", buttonParts(BROWSE_TEXT));
    const openFolder = tree.add(openRow, "openFolder", buttonParts(OPEN_FOLDER_TEXT));
    const newProject = tree.add(openRow, "newProject", buttonParts(NEW_PROJECT_BUTTON_TEXT));
    const examples = tree.add(tree.dialog, "examples", [columnLayout(DIALOG_ROW_GAP)]);
    const onPhone = tree.add(examples, "onPhone", wrappedTextParts(BEST_ON_COMPUTER_TEXT, EXAMPLES_TEXT_WIDTH, tree.look.problem));
    tree.add(examples, "examplesHeading", [textOf(EXAMPLES_HEADING)]);
    const exampleSlots = Array.from({length: MAX_EXAMPLE_PROJECTS}, (_, index) => exampleSlot(tree, examples, index));
    tree.add(examples, "nothingKept", wrappedTextParts(NOTHING_KEPT_TEXT, EXAMPLES_TEXT_WIDTH, tree.look.note));
    const busy = tree.add(tree.dialog, "busy", wrappedTextParts(NO_TEXT, START_SCREEN_TEXT_WIDTH, tree.look.note));
    const problem = tree.add(tree.dialog, "problem", wrappedTextParts(NO_TEXT, START_SCREEN_TEXT_WIDTH, tree.look.problem));
    tree.finish();
    return {modal: tree.modal, firstFocus: folder, noRecent, slots, folder, browse, openFolder, newProject, busy, problem, projects, examples, exampleSlots, onPhone, pairing, pairingCode, pair};
}
