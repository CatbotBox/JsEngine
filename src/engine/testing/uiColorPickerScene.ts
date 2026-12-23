import type {Entity, World} from "../core";
import {UiButton} from "../ui/controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../ui/controls/uiButtonSystem";
import {UiButtonTheme} from "../ui/controls/uiButtonTheme";
import {UiColorField} from "../ui/fields/uiColorField";
import {UI_COLOR_FIELD_SYSTEMS} from "../ui/fields/uiColorFieldSystem";
import {colorPickerOf, openColorPicker} from "../ui/fields/uiColorPickerPopup";
import {UI_INPUT_SYSTEMS} from "../ui/input/uiInputSystems";
import {UiContentBox} from "../ui/node/uiContentBox";
import {measuredContentOf} from "../ui/node/uiEntityContent";
import type {UiOffset} from "../ui/node/uiOffset";
import {UI_POPUP_SYSTEMS} from "../ui/popup/uiPopupDismissSystem";

export const OPEN_COLOR_PICKER_SYSTEMS = [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS];

export interface OpenColorPicker {
    readonly square: () => UiContentBox;
    readonly strip: () => UiContentBox;
}

export function openPickerAt(world: World, offset: UiOffset, value: number): OpenColorPicker {
    world.resources.insert(new UiButtonTheme());
    const button = Object.assign(new UiButton(), {border: "none", paddingX: 0});
    const field = world.entityManager.createEntity("tint", [Object.assign(new UiColorField(), {value}), button, offset]);
    world.step();
    openColorPicker(world, field);
    const contentOf = (part: Entity) => measuredContentOf(world.entityManager, part, new UiContentBox());
    return {square: () => contentOf(colorPickerOf(world, field)!.square), strip: () => contentOf(colorPickerOf(world, field)!.strip)};
}
