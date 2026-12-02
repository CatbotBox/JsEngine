import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {UiColorPicker} from "./uiColorPicker";
import {UI_COLOR_PICKER_PART_ROLES} from "./uiColorPickerPart";
import {closeColorPicker} from "./uiColorPickerPopup";
import {colorGradientPartOf, colorPickerPopupContaining, isOpenColorPicker} from "./uiColorPickerTarget";
import {adoptPickerRgb, setPickerHsv} from "./uiColorPickerValue";
import {clampedFraction} from "./uiColorValue";
import {isPlainEscape} from "../input/uiEscape";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {EMITS_CANCEL, WITHOUT_CANCEL} from "../popup/uiPopupClose";

export const COLOR_PICKER_STEP = 0.01;
export const COLOR_PICKER_SHIFT_STEP = 0.1;

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;

function acceptsPicker(key: Key): boolean {
    return key === Key.Enter || key === Key.Space;
}

export class UiColorPickerKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        return colorPickerPopupContaining(this._world, focused);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.alt || event.meta) return NOT_CONSUMED;
        const part = colorGradientPartOf(this._world, focused);
        if (part === undefined) return NOT_CONSUMED;
        const picker = this._world.entityManager.getComponent<UiColorPicker>(part.picker, UiColorPicker)!;
        if (acceptsPicker(event.key)) {
            closeColorPicker(this._world, picker.field, WITHOUT_CANCEL);
            return CONSUMED;
        }
        const step = event.shift ? COLOR_PICKER_SHIFT_STEP : COLOR_PICKER_STEP;
        return part.role === UI_COLOR_PICKER_PART_ROLES.square ? this.moveOnSquare(event.key, picker, step, focused) : this.moveOnStrip(event.key, picker, step, focused);
    }

    private moveOnSquare(key: Key, picker: UiColorPicker, step: number, focused: Entity): boolean {
        let saturation = picker.saturation, brightness = picker.brightness;
        switch (key) {
            case Key.Left:
                saturation -= step;
                break;
            case Key.Right:
                saturation += step;
                break;
            case Key.Up:
                brightness += step;
                break;
            case Key.Down:
                brightness -= step;
                break;
            default:
                return NOT_CONSUMED;
        }
        setPickerHsv(this._world, picker, picker.hue, clampedFraction(saturation), clampedFraction(brightness), focused, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }

    private moveOnStrip(key: Key, picker: UiColorPicker, step: number, focused: Entity): boolean {
        let hue = picker.hue;
        if (key === Key.Up) hue -= step;
        else if (key === Key.Down) hue += step;
        else return NOT_CONSUMED;
        setPickerHsv(this._world, picker, clampedFraction(hue), picker.saturation, picker.brightness, focused, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }
}

export class UiColorPickerEscapeKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        return colorPickerPopupContaining(this._world, focused);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (!isPlainEscape(event)) return NOT_CONSUMED;
        const popup = colorPickerPopupContaining(this._world, focused);
        if (popup === NULL_ENTITY || !isOpenColorPicker(this._world, popup)) return NOT_CONSUMED;
        const picker = this._world.entityManager.getComponent<UiColorPicker>(popup, UiColorPicker)!;
        adoptPickerRgb(this._world, picker, picker.openedWith, focused, NO_POSITION, NO_POSITION);
        closeColorPicker(this._world, picker.field, EMITS_CANCEL);
        return CONSUMED;
    }
}
