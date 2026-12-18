import type {Component, Entity, World} from "@jsengine/engine/core";
import {parsedHexColor, UiBox, UiColorField, UiInteractable, UiScroll, UiTextField} from "@jsengine/engine/ui";
import {MAX_ICON_TEXT_LENGTH} from "../../model/fileTypeIcons";
import type {FileTypeIcon, FileTypeRow} from "../../model/fileTypeIcons";
import {
    FILE_ICONS_NOTE,
    FILE_ICONS_TITLE,
    FILE_TYPE_ADD_PLACEHOLDER,
    FILE_TYPE_ADD_TEXT,
    FILE_TYPE_REMOVE_TEXT,
    FILE_TYPE_RESET_TEXT,
    FILE_TYPE_TEXT_PLACEHOLDER,
    FILE_TYPES_RESET_ALL_TEXT,
    fileTypeLabel,
} from "../../model/fileTypeIconTexts";
import {CLOSE_TEXT} from "../../model/preferencesTexts";
import {buttonParts, columnLayout, DIALOG_BUTTON_GAP, DIALOG_ROW_GAP, DialogTree, fixedSize, fixedWidth, NO_TEXT, primaryButtonParts, rowLayout, textOf, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";
import type {EditorAppLook} from "./editorAppLook";
import {BADGE_FOREGROUND, badgeBackgroundOf} from "./projectItemLook";
import {UiTreeBuilder} from "./uiTreeBuilder";

export interface FileIconsModal extends ShownDialog {
    readonly list: Entity;
    readonly addSuffix: Entity;
    readonly add: Entity;
    readonly addProblem: Entity;
    readonly resetAll: Entity;
    readonly close: Entity;
}

export interface FileTypeRowParts {
    readonly fileType: string;
    readonly preview: Entity;
    readonly previewText: Entity;
    readonly text: Entity;
    readonly color: Entity;
    readonly reset: Entity;
    readonly removeOrNone: Entity | undefined;
}

export interface FileTypeRows {
    readonly root: Entity;
    readonly rows: readonly FileTypeRowParts[];
}

const DIALOG_NAME = "fileIcons";
const ROWS_NAME = "fileIcons.types";
const LABEL_WIDTH = 18;
const TEXT_FIELD_WIDTH = 6;
const ADD_FIELD_WIDTH = 18;
const LIST_HEIGHT = 16;
const LIST_WIDTH = 66;
const NO_GAP = 0;
const FALLBACK_RGB = 0x000000;

export function iconRgbOf(icon: FileTypeIcon): number {
    return parsedHexColor(icon.background) ?? FALLBACK_RGB;
}

function previewParts(icon: FileTypeIcon, look: EditorAppLook): Component[] {
    const badge = look.projectItem;
    return [Object.assign(new UiBox(), {background: badgeBackgroundOf(icon), cornerRadius: badge.badgeCornerRadius}), rowLayout(NO_GAP, "center"), fixedWidth(badge.badgeWidth)];
}

function iconTextField(icon: FileTypeIcon): UiTextField {
    return Object.assign(new UiTextField(), {text: icon.text, placeholder: FILE_TYPE_TEXT_PLACEHOLDER, maxLength: MAX_ICON_TEXT_LENGTH});
}

function resetParts(row: FileTypeRow): Component[] {
    return [...buttonParts(FILE_TYPE_RESET_TEXT), Object.assign(new UiInteractable(), {disabled: !row.changed})];
}

function addTypeRow(tree: UiTreeBuilder, parent: Entity, row: FileTypeRow, look: EditorAppLook): FileTypeRowParts {
    const name = `[${row.fileType}]`;
    const line = tree.add(parent, name, [rowLayout(DIALOG_ROW_GAP)]);
    tree.add(line, `${name}.label`, [textOf(fileTypeLabel(row.fileType)), fixedWidth(LABEL_WIDTH)]);
    const preview = tree.add(line, `${name}.preview`, previewParts(row.icon, look));
    const previewText = tree.add(preview, `${name}.previewText`, [textOf(row.icon.text, BADGE_FOREGROUND)]);
    const text = tree.add(line, `${name}.text`, [iconTextField(row.icon), fixedWidth(TEXT_FIELD_WIDTH)]);
    const color = tree.add(line, `${name}.color`, [Object.assign(new UiColorField(), {value: iconRgbOf(row.icon)})]);
    const reset = tree.add(line, `${name}.reset`, resetParts(row));
    const removeOrNone = row.origin === "added" ? tree.add(line, `${name}.remove`, buttonParts(FILE_TYPE_REMOVE_TEXT)) : undefined;
    return {fileType: row.fileType, preview, previewText, text, color, reset, removeOrNone};
}

export function spawnFileTypeRows(world: World, list: Entity, rows: readonly FileTypeRow[], look: EditorAppLook): FileTypeRows {
    const tree = new UiTreeBuilder(world, ROWS_NAME);
    const root = tree.add(list, "rows", [columnLayout(NO_GAP)]);
    const parts = rows.map(row => addTypeRow(tree, root, row, look));
    tree.finish();
    return {root, rows: parts};
}

export function spawnFileIconsModal(world: World): FileIconsModal {
    const tree = new DialogTree(world, DIALOG_NAME, FILE_ICONS_TITLE);
    tree.add(tree.dialog, "note", wrappedTextParts(FILE_ICONS_NOTE, LIST_WIDTH, tree.look.note));
    const list = tree.add(tree.dialog, "list", [new UiScroll(), columnLayout(NO_GAP), fixedSize(LIST_WIDTH, LIST_HEIGHT)]);
    const adding = tree.add(tree.dialog, "adding", [rowLayout(DIALOG_ROW_GAP)]);
    const addSuffix = tree.add(adding, "addSuffix", [Object.assign(new UiTextField(), {placeholder: FILE_TYPE_ADD_PLACEHOLDER}), fixedWidth(ADD_FIELD_WIDTH)]);
    const add = tree.add(adding, "add", buttonParts(FILE_TYPE_ADD_TEXT));
    const addProblem = tree.add(tree.dialog, "addProblem", [textOf(NO_TEXT, tree.look.problem)]);
    const footer = tree.add(tree.dialog, "footer", [rowLayout(DIALOG_BUTTON_GAP, "spaceBetween"), fixedWidth(LIST_WIDTH)]);
    const resetAll = tree.add(footer, "resetAll", buttonParts(FILE_TYPES_RESET_ALL_TEXT));
    const close = tree.add(footer, "close", primaryButtonParts(CLOSE_TEXT, tree.look));
    tree.finish();
    return {modal: tree.modal, firstFocus: close, list, addSuffix, add, addProblem, resetAll, close};
}
