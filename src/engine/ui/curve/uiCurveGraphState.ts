import {Component} from "../../core";
import type {CurveValueRange} from "./curveGraphGeometry";

export const NO_SELECTED_KEY = -1;

export class UiCurveGraphState extends Component {
    public selectedKey = NO_SELECTED_KEY;
    public draggedRangeOrNone: CurveValueRange | undefined;
}
