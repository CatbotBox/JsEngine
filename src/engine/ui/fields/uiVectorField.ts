import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiNodeComponent} from "../node/uiNodeComponent";
import type {UiNumberLimits} from "./uiNumberValue";
import {UiVectorFieldState} from "./uiVectorFieldState";

export const MIN_VECTOR_AXES = 2;
export const MAX_VECTOR_AXES = 4;
export const DEFAULT_VECTOR_AXES = 3;
export const DEFAULT_VECTOR_STEP = 0.1;
export const DEFAULT_VECTOR_DECIMALS = 2;
export const DEFAULT_VECTOR_AXIS_LABELS: readonly string[] = ["X", "Y", "Z", "W"];
export const NO_VECTOR_UNIT = "";
export const NO_MIXED_AXES = 0;

export class UiVectorField extends UiNodeComponent implements UiNumberLimits {
    static override readonly requires = [UiLayout, UiInteractable, UiVectorFieldState];

    public axes = DEFAULT_VECTOR_AXES;
    public x = 0;
    public y = 0;
    public z = 0;
    public w = 0;
    public mixedAxes = NO_MIXED_AXES;
    public min = Number.NEGATIVE_INFINITY;
    public max = Number.POSITIVE_INFINITY;
    public step = DEFAULT_VECTOR_STEP;
    public decimals = DEFAULT_VECTOR_DECIMALS;
    public exact = false;
    public labels: string[] = [];
    public unit = NO_VECTOR_UNIT;
}
