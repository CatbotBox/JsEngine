import {EntityCommandBufferSystem, NULL_ENTITY} from "../core";
import type {Component, Entity, World} from "../core";
import {PACKED_RGB_MASK} from "../rendering/packedRgb";
import type {Rgb} from "../scene/fieldTypeAliases";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {borderInsetOf} from "./layout/flexStyle";
import {UiBlocksGameInput} from "./uiBlocksGameInput";
import {UiBox} from "./uiBox";
import {UiColorField} from "./uiColorField";
import {HEX_COLOR_COLUMNS, pickerGapColumns, wholePickerUnits} from "./uiColorFieldColumns";
import {NO_PICKER_ENTITIES, UiColorFieldState} from "./uiColorFieldState";
import type {UiColorFieldTheme} from "./uiColorFieldTheme";
import {colorFieldThemeOf} from "./uiColorFieldTheme";
import {UiColorPicker} from "./uiColorPicker";
import {UI_COLOR_PICKER_PART_ROLES, UiColorPickerPart} from "./uiColorPickerPart";
import type {UiColorPickerPartRole} from "./uiColorPickerPart";
import {hexColorText, hsvOfRgbInto, LOWEST_FRACTION, UiHsvColor} from "./uiColorValue";
import {UiFocusable} from "./uiFocusable";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {UiPopup} from "./uiPopup";
import {closeUiPopup} from "./uiPopupClose";
import {UiSize} from "./uiSize";
import {UiTextField} from "./uiTextField";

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

function gradientPartComponents(picker: Entity, role: UiColorPickerPartRole, columns: number, rows: number, theme: Readonly<UiColorFieldTheme>, row: Entity): Component[] {
    const box = new UiBox();
    box.border = theme.partBorder;
    box.borderColor = theme.partBorderColor;
    box.focusedBorderColor = theme.focusedPartBorderColor;
    const inset = BORDER_SIDES * borderInsetOf(box);
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = wholePickerUnits(columns) + inset;
    size.heightMode = "fixed";
    size.height = wholePickerUnits(rows) + inset;
    const interactable = new UiInteractable();
    interactable.click = false;
    interactable.drag = true;
    return [pickerPart(picker, role), box, size, interactable, new UiFocusable(), new Parent(row)];
}

function hexPartComponents(picker: Entity, rgb: Rgb, theme: Readonly<UiColorFieldTheme>): Component[] {
    const textField = new UiTextField();
    textField.text = hexColorText(rgb);
    textField.maxLength = HEX_COLOR_COLUMNS;
    textField.foreground = theme.hexForeground;
    const box = new UiBox();
    box.background = theme.hexBackground;
    box.focusedBackground = theme.focusedHexBackground;
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = HEX_COLOR_COLUMNS + CARET_COLUMNS;
    return [pickerPart(picker, UI_COLOR_PICKER_PART_ROLES.hex), textField, box, size, new Parent(picker)];
}

function rowComponents(theme: Readonly<UiColorFieldTheme>, picker: Entity, parts: PickerParts): Component[] {
    const layout = new UiLayout();
    layout.direction = "row";
    layout.gap = pickerGapColumns(theme);
    return [layout, new Parent(picker), new Children(parts.square, parts.strip)];
}

function rootComponents(field: Entity, rgb: Rgb, theme: Readonly<UiColorFieldTheme>, parts: PickerParts): Component[] {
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
    picker.shown = rgb;
    const box = new UiBox();
    box.background = theme.popupBackground;
    box.border = theme.popupBorder;
    box.borderColor = theme.popupBorderColor;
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
    buffer.addComponents(root, rootComponents(field, rgb, theme, parts));
    state.popup = root;
    state.opening = true;
    state.spawned = [root, row, square, strip, hex];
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
}

export function colorPickerOf(world: World, field: Entity): UiColorPicker | undefined {
    const entityManager = world.entityManager;
    const state = entityManager.getComponent<UiColorFieldState>(field, UiColorFieldState);
    if (state === undefined || state.popup === NULL_ENTITY || !entityManager.exists(state.popup)) return undefined;
    return entityManager.getComponent<UiColorPicker>(state.popup, UiColorPicker);
}
