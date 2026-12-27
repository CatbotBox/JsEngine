import type {Entity, World} from "../../core";
import {UiColorField} from "./uiColorField";
import type {UiColorPicker} from "./uiColorPicker";
import {hsvOfRgbInto, rgbOfHsv, UiHsvColor} from "./uiColorValue";
import {UiEvents} from "../input/uiEvents";
import {editsUncommittedText} from "./uiNumberFieldText";
import {UiTextField} from "../textField/uiTextField";
import {hexColorText} from "../../rendering/hexColor";
import type {Color} from "../../rendering/color";
import {UiTextFieldState} from "../textField/uiTextFieldState";

export function showPickerHex(world: World, picker: Readonly<UiColorPicker>): void {
    const entityManager = world.entityManager;
    if (!entityManager.exists(picker.hex)) return;
    const textField = entityManager.getComponent<UiTextField>(picker.hex, UiTextField);
    const state = entityManager.getComponent<UiTextFieldState>(picker.hex, UiTextFieldState);
    if (textField === undefined || state === undefined || editsUncommittedText(textField, state)) return;
    const text = hexColorText(picker.shown);
    if (textField.text !== text) textField.text = text;
}

function showPickerRgb(world: World, picker: UiColorPicker, rgb: Color): void {
    if (picker.shown !== rgb) picker.shown = rgb;
    showPickerHex(world, picker);
}

function writeFieldRgb(world: World, picker: Readonly<UiColorPicker>, rgb: Color, mixed: boolean, origin: Entity, x: number, y: number): void {
    const field = world.entityManager.getComponent<UiColorField>(picker.field, UiColorField);
    if (field === undefined || (field.value === rgb && field.mixed === mixed)) return;
    field.value = rgb;
    field.mixed = mixed;
    world.resources.getOrCreate(UiEvents).emit("change", picker.field, origin, x, y);
}

function aimPickerAt(picker: UiColorPicker, rgb: Color): void {
    if (rgb === picker.shown) return;
    const hsv = hsvOfRgbInto(new UiHsvColor(), rgb, picker.hue, picker.saturation);
    if (picker.hue !== hsv.hue) picker.hue = hsv.hue;
    if (picker.saturation !== hsv.saturation) picker.saturation = hsv.saturation;
    if (picker.brightness !== hsv.brightness) picker.brightness = hsv.brightness;
}

export function setPickerHsv(world: World, picker: UiColorPicker, hue: number, saturation: number, brightness: number, origin: Entity, x: number, y: number): void {
    if (picker.hue !== hue) picker.hue = hue;
    if (picker.saturation !== saturation) picker.saturation = saturation;
    if (picker.brightness !== brightness) picker.brightness = brightness;
    const rgb = rgbOfHsv(hue, saturation, brightness);
    showPickerRgb(world, picker, rgb);
    writeFieldRgb(world, picker, rgb, false, origin, x, y);
}

export function adoptPickerRgb(world: World, picker: UiColorPicker, rgb: Color, origin: Entity, x: number, y: number): void {
    aimPickerAt(picker, rgb);
    showPickerRgb(world, picker, rgb);
    writeFieldRgb(world, picker, rgb, false, origin, x, y);
}

export function followPickerRgb(world: World, picker: UiColorPicker, rgb: Color): void {
    aimPickerAt(picker, rgb);
    showPickerRgb(world, picker, rgb);
}

export function revertColorPicker(world: World, picker: UiColorPicker, origin: Entity, x: number, y: number): void {
    followPickerRgb(world, picker, picker.openedWith);
    writeFieldRgb(world, picker, picker.openedWith, picker.openedMixed, origin, x, y);
}
