import {UiNodeComponent} from "./uiNodeComponent";
import {DEFAULT_NUMBER_MAX} from "./uiNumberValue";
import type {UiNumberValue} from "./uiNumberValue";
import {UiTextField} from "./uiTextField";

export class UiNumberField extends UiNodeComponent implements UiNumberValue {
    static override readonly requires = [UiTextField];

    public value = 0;
    public mixed = false;
    public min = 0;
    public max = DEFAULT_NUMBER_MAX;
    public step = 1;
    public decimals = 0;
}
