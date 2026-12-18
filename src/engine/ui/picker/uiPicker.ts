import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiPickerState} from "./uiPickerState";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

export const DEFAULT_PICKER_PLACEHOLDER = "Search";
export const NO_PICKER_CHOICE = NO_ROW_INDEX;
export const NO_PICKER_GROUP = "";
export const NO_PICKER_DETAIL = "";

export type UiPickerItemListing = "always" | "browsing" | "searching";

export const UI_PICKER_ITEM_LISTINGS: Readonly<Record<UiPickerItemListing, UiPickerItemListing>> = {always: "always", browsing: "browsing", searching: "searching"};

export class UiPickerItem {
    public label = "";
    public group = NO_PICKER_GROUP;
    public detail = NO_PICKER_DETAIL;
    public disabled = false;
    public listing: UiPickerItemListing = UI_PICKER_ITEM_LISTINGS.always;
    public keepsOpen = false;
}

export function pickerItem(label: string, group = NO_PICKER_GROUP, detail = NO_PICKER_DETAIL): UiPickerItem {
    return Object.assign(new UiPickerItem(), {label, group, detail});
}

export class UiPicker extends UiNodeComponent {
    static override readonly requires = [UiPickerState];

    public items: UiPickerItem[] = [];
    public placeholder = DEFAULT_PICKER_PLACEHOLDER;
    public chosen = NO_PICKER_CHOICE;
    public highlighted = NO_PICKER_CHOICE;
}
