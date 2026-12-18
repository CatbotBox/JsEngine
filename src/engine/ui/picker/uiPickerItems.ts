import {borderInsetOf} from "../layout/flexStyle";
import {SCROLLBAR_THICKNESS_UNITS} from "../layout/scrollbarGeometry";
import {rankedSearchIndices, searchNeedle} from "../text/searchRanking";
import {lineWidthUnits} from "../text/textColumns";
import type {UiTextMetrics} from "../text/textMetrics";
import {NO_PICKER_DETAIL, NO_PICKER_GROUP, UI_PICKER_ITEM_LISTINGS} from "./uiPicker";
import type {UiPickerItem, UiPickerItemListing} from "./uiPicker";
import type {UiPickerTheme} from "./uiPickerTheme";

const MIN_VISIBLE_ROWS = 1;
const ROW_PADDING_COLUMNS = 2;
const BORDER_SIDES = 2;
const NO_COLUMNS = 0;
const NO_NEEDLE_LENGTH = 0;

export function pickerItemSearchText(item: Readonly<UiPickerItem>, theme: Readonly<UiPickerTheme>): string {
    return item.group === NO_PICKER_GROUP ? item.label : item.group + theme.groupSeparator + item.label;
}

export function pickerItemRowText(item: Readonly<UiPickerItem>, theme: Readonly<UiPickerTheme>): string {
    const text = pickerItemSearchText(item, theme);
    return item.detail === NO_PICKER_DETAIL ? text : text + theme.detailSeparator + item.detail;
}

export function filteredPickerItems(items: readonly Readonly<UiPickerItem>[], query: string, theme: Readonly<UiPickerTheme>): number[] {
    const needle = searchNeedle(query);
    const unlisted: UiPickerItemListing = needle.length === NO_NEEDLE_LENGTH ? UI_PICKER_ITEM_LISTINGS.searching : UI_PICKER_ITEM_LISTINGS.browsing;
    const listed: number[] = [];
    for (let index = 0; index < items.length; index++) {
        if (items[index].listing !== unlisted) listed.push(index);
    }
    return rankedSearchIndices(needle, listed.length, at => items[listed[at]].label, at => pickerItemSearchText(items[listed[at]], theme)).map(at => listed[at]);
}

export function visiblePickerRows(theme: Readonly<UiPickerTheme>, count: number): number {
    return Math.max(MIN_VISIBLE_ROWS, Math.min(count, Math.floor(theme.maxVisibleRows)));
}

export function pickerPopupWidth(items: readonly Readonly<UiPickerItem>[], anchorWidth: number, theme: Readonly<UiPickerTheme>, metrics: UiTextMetrics): number {
    let widest = NO_COLUMNS;
    for (let i = 0; i < items.length; i++) widest = Math.max(widest, lineWidthUnits(pickerItemRowText(items[i], theme), metrics));
    const scrollbar = items.length > visiblePickerRows(theme, items.length) ? SCROLLBAR_THICKNESS_UNITS : NO_COLUMNS;
    const fitted = widest + ROW_PADDING_COLUMNS + BORDER_SIDES * borderInsetOf({border: theme.popupBorder}) + scrollbar;
    return Math.max(anchorWidth, Math.min(theme.maxWidth, Math.max(theme.minWidth, fitted)));
}
