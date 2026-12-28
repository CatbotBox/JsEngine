import type {Component, Entity} from "../../core";
import {NotSaved} from "../../scene/notSaved";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBlocksGameInput} from "../input/uiBlocksGameInput";
import {UiBox} from "../node/uiBox";
import {UiFocusable} from "../input/uiFocusable";
import {UiLayout} from "../node/uiLayout";
import {UI_LIST_SELECTION_MODES, UiList} from "../list/uiList";
import {UiListSelection} from "../list/uiListSelection";
import type {UiPicker} from "./uiPicker";
import {UiPickerList} from "./uiPickerList";
import {showPickerRows} from "./uiPickerRows";
import type {EnabledStateSetter, PickerRowEntities} from "./uiPickerRows";
import type {UiPickerTheme} from "./uiPickerTheme";
import {UiPopup} from "../popup/uiPopup";
import {UiSize} from "../node/uiSize";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";

const NOT_IN_TAB_ORDER = -1;
const FILL_WEIGHT = 1;

function filling(): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fill", width: FILL_WEIGHT});
}

export function pickerPopupComponents(anchor: Entity, width: number, theme: Readonly<UiPickerTheme>, parts: readonly Entity[]): Component[] {
    const popup = Object.assign(new UiPopup(), {anchor});
    const box = Object.assign(new UiBox(), {background: theme.popupBackground, border: theme.popupBorder, borderColor: theme.popupBorderColor});
    const size = Object.assign(new UiSize(), {minWidth: width});
    const focusable = Object.assign(new UiFocusable(), {tabIndex: NOT_IN_TAB_ORDER});
    return [popup, box, new UiLayout(), size, focusable, new UiBlocksGameInput(), new Children(...parts), new NotSaved()];
}

export function pickerSearchComponents(picker: Readonly<UiPicker>, theme: Readonly<UiPickerTheme>, root: Entity): Component[] {
    return [Object.assign(new UiTextField(), {placeholder: picker.placeholder}), Object.assign(new UiBox(), {background: theme.searchBackground}), filling(), new Parent(root)];
}

export function pickerEmptyComponents(theme: Readonly<UiPickerTheme>, root: Entity): Component[] {
    return [Object.assign(new UiText(), {text: theme.emptyText, foreground: theme.emptyForeground}), new Parent(root)];
}

export function pickerListComponents(picker: Entity, filtered: readonly number[], highlightedItem: number, theme: Readonly<UiPickerTheme>, root: Entity, entities: PickerRowEntities, enabled: EnabledStateSetter): Component[] {
    const list = Object.assign(new UiList(), {selection: UI_LIST_SELECTION_MODES.single, selectedRowBackground: theme.highlightBackground, selectedRowForeground: theme.highlightForeground});
    const parts = {list, size: Object.assign(filling(), {heightMode: "fixed"}), selection: new UiListSelection(), pickerList: Object.assign(new UiPickerList(), {picker}), highlightedItem};
    showPickerRows(parts, filtered, theme, entities, enabled);
    const focusable = Object.assign(new UiFocusable(), {tabIndex: NOT_IN_TAB_ORDER, focusOnClick: false});
    return [parts.list, parts.size, parts.selection, parts.pickerList, focusable, new Parent(root)];
}
