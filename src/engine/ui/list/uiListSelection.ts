import {Component} from "../../core";
import {NO_ROW_INDEX} from "./uiRowIndex";

export const NO_LIST_ROWS: readonly number[] = [];

const HALVES = 2;

export function includesRow(ascending: readonly number[], index: number): boolean {
    let low = 0, high = ascending.length - 1;
    while (low <= high) {
        const middle = Math.floor((low + high) / HALVES);
        const value = ascending[middle];
        if (value === index) return true;
        if (value < index) low = middle + 1;
        else high = middle - 1;
    }
    return false;
}

export class UiListSelection extends Component {
    public selected: readonly number[] = NO_LIST_ROWS;
    public anchor = NO_ROW_INDEX;
    public cursor = NO_ROW_INDEX;
    public activated = NO_ROW_INDEX;

    public isSelected(index: number): boolean {
        return includesRow(this.selected, index);
    }
}
