import {EntityCommandBufferSystem, NULL_ENTITY} from "../../core";
import type {Component, Entity, World} from "../../core";
import {PACKED_RGB_MASK} from "../../rendering/packedRgb";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import type {Rgb} from "../../scene/fieldTypeAliases";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {borderInsetOf} from "../layout/flexStyle";
import {UiBlocksGameInput} from "../input/uiBlocksGameInput";
import {UiBox} from "../node/uiBox";
import {UiColorField} from "./uiColorField";
import {HEX_COLOR_COLUMNS, pickerGapColumns, wholePickerUnits} from "./uiColorFieldColumns";
import {NO_PICKER_ENTITIES, UiColorFieldState} from "./uiColorFieldState";
import type {UiColorFieldTheme} from "./uiColorFieldTheme";
import {colorFieldThemeOf} from "./uiColorFieldTheme";
import {UiColorPicker} from "./uiColorPicker";
import {UI_COLOR_PICKER_PART_ROLES, UiColorPickerPart} from "./uiColorPickerPart";
import type {UiColorPickerPartRole} from "./uiColorPickerPart";
import {hexColorText, hsvOfRgbInto, LOWEST_FRACTION, UiHsvColor} from "./uiColorValue";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {returnUiFocus} from "../popup/uiHierarchyClose";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiPopup} from "../popup/uiPopup";
import {closeUiPopup} from "../popup/uiPopupClose";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "../textField/uiTextField";

const CARET_COLUMNS = 1;
const UNNAMED_FIELD = "colorField";
const PICKER_NAME_SUFFIX = ".colorPicker";
const ROW_NAME_SUFFIX = ".colorPickerRow";
const SQUARE_NAME_SUFFIX = ".colorPickerSquare";
const STRIP_NAME_SUFFIX = ".colorPickerStrip";
const HEX_NAME_SUFFIX = ".colorPickerHex";
const BORDER_SIDES = 2;
const NOT_IN_TAB_ORDER = -1;
const OPENING_HUE = LOWEST_FRACTION;
const OPENING_SATURATION = LOWEST_FRACTION;

interface PickerParts {
    readonly row: Entity;
    readonly square: Entity;
    readonly strip: Entity;
    readonly hex: Entity;
}

function pickerPart(picker: Entity, role: UiColorPickerPartRole): UiColorPickerPart {
    const part = new UiColorPickerPart();
    part.picker = picker;
    part.role = role;
    return part;
}

function applyGradientPartLook(box: UiBox, size: UiSize, columns: number, rows: number, theme: Readonly<UiColorFieldTheme>): void {
    if (box.border !== theme.partBorder) box.border = theme.partBorder;
    if (box.borderColor !== theme.partBorderColor) box.borderColor = theme.partBorderColor;
    if (box.focusedBorderColor !== theme.focusedPartBorderColor) box.focusedBorderColor = theme.focusedPartBorderColor;
    const inset = BORDER_SIDES * borderInsetOf(box);
    const width = wholePickerUnits(columns) + inset, height = wholePickerUnits(rows) + inset;
    if (size.width !== width) size.width = width;
    if (size.height !== height) size.height = height;
}

function applyHexLook(textField: UiTextField, box: UiBox, theme: Readonly<UiColorFieldTheme>): void {
    if (textField.foreground !== theme.hexForeground) textField.foreground = theme.hexForeground;
    if (box.background !== theme.hexBackground) box.background = theme.hexBackground;
    if (box.focusedBackground !== theme.focusedHexBackground) box.focusedBackground = theme.focusedHexBackground;
}

function applyPickerBox(box: UiBox, theme: Readonly<UiColorFieldTheme>): void {
    if (box.background !== theme.popupBackground) box.background = theme.popupBackground;
    if (box.border !== theme.popupBorder) box.border = theme.popupBorder;
    if (box.borderColor !== theme.popupBorderColor) box.borderColor = theme.popupBorderColor;
}

function applyRowGap(layout: UiLayout, theme: Readonly<UiColorFieldTheme>): void {
    const gap = pickerGapColumns(theme);
    if (layout.gap !== gap) layout.gap = gap;
}

function gradientPartComponents(picker: Entity, role: UiColorPickerPartRole, columns: number, rows: number, theme: Readonly<UiColorFieldTheme>, row: Entity): Component[] {
    const box = new UiBox();
    const size = new UiSize();
    size.widthMode = "fixed";
    size.heightMode = "fixed";
    applyGradientPartLook(box, size, columns, rows, theme);
    const interactable = new UiInteractable();
    interactable.click = false;
    interactable.drag = true;
    return [pickerPart(picker, role), box, size, interactable, new UiFocusable(), new Parent(row)];
}

function hexPartComponents(picker: Entity, rgb: Rgb, theme: Readonly<UiColorFieldTheme>): Component[] {
    const textField = new UiTextField();
    textField.text = hexColorText(rgb);
    textField.maxLength = HEX_COLOR_COLUMNS;
    const box = new UiBox();
    applyHexLook(textField, box, theme);
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = HEX_COLOR_COLUMNS + CARET_COLUMNS;
    return [pickerPart(picker, UI_COLOR_PICKER_PART_ROLES.hex), textField, box, size, new Parent(picker)];
}

function rowComponents(theme: Readonly<UiColorFieldTheme>, picker: Entity, parts: PickerParts): Component[] {
    const layout = new UiLayout();
    layout.direction = "row";
    applyRowGap(layout, theme);
    return [layout, new Parent(picker), new Children(parts.square, parts.strip)];
}

function rootComponents(field: Entity, rgb: Rgb, mixed: boolean, theme: Readonly<UiColorFieldTheme>, parts: PickerParts): Component[] {
    const popup = new UiPopup();
    popup.anchor = field;
    popup.dismissOnEscape = false;
    const hsv = hsvOfRgbInto(new UiHsvColor(), rgb, OPENING_HUE, OPENING_SATURATION);
    const picker = new UiColorPicker();
    picker.field = field;
    picker.square = parts.square;
    picker.strip = parts.strip;
    picker.hex = parts.hex;
    picker.hue = hsv.hue;
    picker.saturation = hsv.saturation;
    picker.brightness = hsv.brightness;
    picker.openedWith = rgb;
    picker.openedMixed = mixed;
    picker.shown = rgb;
    const box = new UiBox();
    applyPickerBox(box, theme);
    const layout = new UiLayout();
    layout.align = "start";
    const focusable = new UiFocusable();
    focusable.tabIndex = NOT_IN_TAB_ORDER;
    return [popup, picker, box, layout, focusable, new UiBlocksGameInput(), new Children(parts.row, parts.hex)];
}

export function openColorPicker(world: World, field: Entity): void {
    const entityManager = world.entityManager;
    const colorField = entityManager.getComponent<UiColorField>(field, UiColorField);
    const state = entityManager.getComponent<UiColorFieldState>(field, UiColorFieldState);
    if (colorField === undefined || state === undefined || state.popup !== NULL_ENTITY) return;
    const theme = colorFieldThemeOf(world);
    const rgb = colorField.value & PACKED_RGB_MASK;
    const name = entityManager.nameOf(field) ?? UNNAMED_FIELD;
    const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    const root = buffer.createEntity(name + PICKER_NAME_SUFFIX);
    const row = buffer.createEntity(name + ROW_NAME_SUFFIX);
    const square = buffer.createEntity(name + SQUARE_NAME_SUFFIX,
        gradientPartComponents(root, UI_COLOR_PICKER_PART_ROLES.square, theme.squareColumns, theme.squareRows, theme, row));
    const strip = buffer.createEntity(name + STRIP_NAME_SUFFIX,
        gradientPartComponents(root, UI_COLOR_PICKER_PART_ROLES.strip, theme.stripColumns, theme.squareRows, theme, row));
    const hex = buffer.createEntity(name + HEX_NAME_SUFFIX, hexPartComponents(root, rgb, theme));
    const parts: PickerParts = {row, square, strip, hex};
    buffer.addComponents(row, rowComponents(theme, root, parts));
    buffer.addComponents(root, rootComponents(field, rgb, colorField.mixed, theme, parts));
    state.popup = root;
    state.opening = true;
    state.spawned = [root, row, square, strip, hex];
    const focus = world.resources.getOrCreate(UiFocus);
    focus.focus(square, focus.focusVisible);
}

export function restyleColorPicker(world: World, pickerEntity: Entity, theme: Readonly<UiColorFieldTheme>): void {
    const entityManager = world.entityManager;
    const picker = entityManager.getComponent<UiColorPicker>(pickerEntity, UiColorPicker);
    if (picker === undefined) return;
    const box = entityManager.getComponent<UiBox>(pickerEntity, UiBox);
    if (box !== undefined) applyPickerBox(box, theme);
    const restyleGradient = (part: Entity, columns: number) => {
        const partBox = entityManager.getComponent<UiBox>(part, UiBox), size = entityManager.getComponent<UiSize>(part, UiSize);
        if (partBox !== undefined && size !== undefined) applyGradientPartLook(partBox, size, columns, theme.squareRows, theme);
    };
    restyleGradient(picker.square, theme.squareColumns);
    restyleGradient(picker.strip, theme.stripColumns);
    const textField = entityManager.getComponent<UiTextField>(picker.hex, UiTextField), hexBox = entityManager.getComponent<UiBox>(picker.hex, UiBox);
    if (textField !== undefined && hexBox !== undefined) applyHexLook(textField, hexBox, theme);
    const row = parentEntityOf(world, picker.square);
    const rowLayout = row === undefined ? undefined : entityManager.getComponent<UiLayout>(row, UiLayout);
    if (rowLayout !== undefined) applyRowGap(rowLayout, theme);
}

export function forgetColorPicker(state: UiColorFieldState): void {
    state.popup = NULL_ENTITY;
    state.opening = false;
    state.spawned = NO_PICKER_ENTITIES;
}

export function closeColorPicker(world: World, field: Entity, emitsCancel: boolean): void {
    const state = world.entityManager.getComponent<UiColorFieldState>(field, UiColorFieldState);
    if (state === undefined || state.popup === NULL_ENTITY) return;
    const popup = state.popup, spawned = state.spawned;
    forgetColorPicker(state);
    if (world.entityManager.exists(popup)) {
        closeUiPopup(world, popup, emitsCancel);
        return;
    }
    const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    for (let i = 0; i < spawned.length; i++) buffer.destroyEntity(spawned[i]);
    const focus = world.resources.getOrCreate(UiFocus);
    if (spawned.includes(focus.focused)) returnUiFocus(world, focus, field);
}

export function colorPickerOf(world: World, field: Entity): UiColorPicker | undefined {
    const entityManager = world.entityManager;
    const state = entityManager.getComponent<UiColorFieldState>(field, UiColorFieldState);
    if (state === undefined || state.popup === NULL_ENTITY || !entityManager.exists(state.popup)) return undefined;
    return entityManager.getComponent<UiColorPicker>(state.popup, UiColorPicker);
}
