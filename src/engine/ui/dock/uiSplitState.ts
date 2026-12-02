import {Component} from "../../core";
import type {Entity} from "../../core";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

export const NO_SPLIT_LENGTHS: readonly number[] = [];
export const NO_SPLIT_HANDLES: readonly Entity[] = [];
export const NOT_FITTED = -1;

export class UiSplitState extends Component {
    public lengths: readonly number[] = NO_SPLIT_LENGTHS;
    public fittedSizes: readonly number[] = NO_SPLIT_LENGTHS;
    public fittedMinimums: readonly number[] = NO_SPLIT_LENGTHS;
    public fittedExtent = NOT_FITTED;
    public fittedThickness = NOT_FITTED;
    public dragged = NO_ROW_INDEX;
    public dragStart = 0;
    public dragLengths: readonly number[] = NO_SPLIT_LENGTHS;
    public dragMinimums: readonly number[] = NO_SPLIT_LENGTHS;
    public handles: readonly Entity[] = NO_SPLIT_HANDLES;
    public focusedGap = NO_ROW_INDEX;
}
