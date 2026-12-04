import type {Entity} from "../../core";
import type {UiList} from "../list/uiList";
import {NO_LIST_ROWS} from "../list/uiListSelection";
import type {UiListSelection} from "../list/uiListSelection";
import {visiblePickerRows} from "./uiPickerItems";
import type {UiPickerList} from "./uiPickerList";
import type {UiPickerTheme} from "./uiPickerTheme";
import {FIRST_ROW_INDEX, NO_ROW_INDEX} from "../list/uiRowIndex";
import type {UiSize} from "../node/uiSize";

const NO_ROWS = 0;

export interface EnabledStateSetter {
    setEnabledState(entity: Entity, enabled: boolean): void;
}

export interface PickerRowParts {
    readonly list: UiList;
    readonly size: UiSize;
    readonly selection: UiListSelection;
    readonly pickerList: UiPickerList;
}

export interface PickerRowEntities {
    readonly list: Entity;
    readonly empty: Entity;
}

export function highlightPickerRow(selection: UiListSelection, index: number): void {
    selection.selected = index === NO_ROW_INDEX ? NO_LIST_ROWS : [index];
    selection.cursor = index;
    selection.anchor = index;
}

export function showPickerRows(parts: PickerRowParts, filtered: readonly number[], theme: Readonly<UiPickerTheme>, entities: PickerRowEntities, enabled: EnabledStateSetter): void {
    const count = filtered.length;
    parts.pickerList.filtered = filtered;
    parts.list.rowCount = count;
    parts.size.height = visiblePickerRows(theme, count) * parts.list.rowHeight;
    highlightPickerRow(parts.selection, count > NO_ROWS ? FIRST_ROW_INDEX : NO_ROW_INDEX);
    enabled.setEnabledState(entities.list, count > NO_ROWS);
    enabled.setEnabledState(entities.empty, count === NO_ROWS);
}
