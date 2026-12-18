import type {Component, Entity, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {pickerItem, UiBox, UiButton, UiColorField, UiImage, UiInteractable, UiPicker, UiScroll, UiTextField} from "@jsengine/engine/ui";
import type {UiPickerItem} from "@jsengine/engine/ui";
import type {FileTypeIcon, FileTypeRow} from "../../model/fileTypeIcons";
import {BUILT_IN_PICTURES} from "../../model/fileTypePictures";
import {
    BUILT_IN_PICTURES_GROUP,
    FILE_ICONS_NOTE,
    FILE_ICONS_TITLE,
    FILE_TYPE_ADD_PLACEHOLDER,
    FILE_TYPE_ADD_TEXT,
    FILE_TYPE_PICTURE_PLACEHOLDER,
    FILE_TYPE_REMOVE_TEXT,
    FILE_TYPE_RESET_TEXT,
    FILE_TYPES_RESET_ALL_TEXT,
    fileTypeLabel,
    pictureLabel,
    PROJECT_IMAGES_GROUP,
} from "../../model/fileTypeIconTexts";
import {CLOSE_TEXT} from "../../model/preferencesTexts";
import {buttonParts, columnLayout, DIALOG_BUTTON_GAP, DIALOG_ROW_GAP, DialogTree, fixedSize, fixedWidth, NO_TEXT, primaryButtonParts, rowLayout, textOf, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {badgeBackgroundOf, badgeForegroundOf, iconRgbOf, pictureBoxOf} from "./projectItemLook";
import type {ShownPicture} from "./projectItemLook";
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
    readonly previewTextOrNone: Entity | undefined;
    readonly previewImageOrNone: Entity | undefined;
    readonly picture: Entity;
    readonly color: Entity;
    readonly reset: Entity;
    readonly removeOrNone: Entity | undefined;
}

export interface FileTypeRows {
    readonly root: Entity;
    readonly rows: readonly FileTypeRowParts[];
}

export interface PreviewColors {
    readonly background: TextColor;
    readonly foreground: TextColor;
}

export interface RowPreview {
    readonly pictureOrNone: ShownPicture | undefined;
    readonly text: string;
    readonly colors: PreviewColors;
}

export type RowPreviewOf = (row: FileTypeRow) => RowPreview;

export interface PictureChoice {
    readonly picture: string;
    readonly item: UiPickerItem;
}

export const PREVIEW_PICTURE = pictureBoxOf("tree");

const NO_PREVIEW_COLORS: PreviewColors = {background: TextColor.DEFAULT, foreground: TextColor.DEFAULT};

const DIALOG_NAME = "fileIcons";
const ROWS_NAME = "fileIcons.types";
const LABEL_WIDTH = 16;
const PICTURE_FIELD_WIDTH = 14;
const ADD_FIELD_WIDTH = 18;
const LIST_HEIGHT = 16;
const LIST_WIDTH = 72;
const NO_GAP = 0;

export function pictureChoicesOf(projectImages: readonly string[]): PictureChoice[] {
    const builtIn = BUILT_IN_PICTURES.map(picture => ({picture, item: pickerItem(pictureLabel(picture), BUILT_IN_PICTURES_GROUP)}));
    return [...builtIn, ...projectImages.map(path => ({picture: path, item: pickerItem(pictureLabel(path), PROJECT_IMAGES_GROUP)}))];
}

function previewParts(look: EditorAppLook, preview: RowPreview): Component[] {
    const badge = look.projectItem;
    return [Object.assign(new UiBox(), {background: preview.colors.background, cornerRadius: badge.badgeCornerRadius}), rowLayout(NO_GAP, "center"), fixedWidth(badge.badgeWidth)];
}

function previewImageParts(picture: ShownPicture): Component[] {
    return [Object.assign(new UiImage(), {image: picture.image, tint: picture.tint, fit: "stretch"}), fixedSize(picture.width, picture.height)];
}

function pictureParts(icon: FileTypeIcon, choices: readonly PictureChoice[]): Component[] {
    const picker = Object.assign(new UiPicker(), {items: choices.map(choice => choice.item), placeholder: FILE_TYPE_PICTURE_PLACEHOLDER});
    const label = Object.assign(textOf(pictureLabel(icon.picture)), {overflow: "ellipsis"});
    return [picker, new UiButton(), label, fixedWidth(PICTURE_FIELD_WIDTH)];
}

function resetParts(row: FileTypeRow): Component[] {
    return [...buttonParts(FILE_TYPE_RESET_TEXT), Object.assign(new UiInteractable(), {disabled: !row.changed})];
}

function addTypeRow(tree: UiTreeBuilder, parent: Entity, row: FileTypeRow, look: EditorAppLook, choices: readonly PictureChoice[], preview: RowPreview): FileTypeRowParts {
    const name = `[${row.fileType}]`;
    const line = tree.add(parent, name, [rowLayout(DIALOG_ROW_GAP)]);
    tree.add(line, `${name}.label`, [textOf(fileTypeLabel(row.fileType)), fixedWidth(LABEL_WIDTH)]);
    const box = tree.add(line, `${name}.preview`, previewParts(look, preview));
    const picture = preview.pictureOrNone;
    const previewTextOrNone = picture === undefined ? tree.add(box, `${name}.previewText`, [textOf(preview.text, preview.colors.foreground)]) : undefined;
    const previewImageOrNone = picture === undefined ? undefined : tree.add(box, `${name}.previewImage`, previewImageParts(picture));
    const chooser = tree.add(line, `${name}.picture`, pictureParts(row.icon, choices));
    const color = tree.add(line, `${name}.color`, [Object.assign(new UiColorField(), {value: iconRgbOf(row.icon)})]);
    const reset = tree.add(line, `${name}.reset`, resetParts(row));
    const removeOrNone = row.origin === "added" ? tree.add(line, `${name}.remove`, buttonParts(FILE_TYPE_REMOVE_TEXT)) : undefined;
    return {fileType: row.fileType, preview: box, previewTextOrNone, previewImageOrNone, picture: chooser, color, reset, removeOrNone};
}

export function spawnFileTypeRows(world: World, list: Entity, rows: readonly FileTypeRow[], choices: readonly PictureChoice[], previewOf: RowPreviewOf): FileTypeRows {
    const tree = new UiTreeBuilder(world, ROWS_NAME), look = editorAppLookOf(world);
    const root = tree.add(list, "rows", [columnLayout(NO_GAP)]);
    const parts = rows.map(row => addTypeRow(tree, root, row, look, choices, previewOf(row)));
    tree.finish();
    return {root, rows: parts};
}

export function previewColorsOf(icon: FileTypeIcon, look: EditorAppLook): PreviewColors {
    if (look.projectItem.pictureOrNone !== undefined) return NO_PREVIEW_COLORS;
    return {background: badgeBackgroundOf(icon), foreground: badgeForegroundOf(icon)};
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
