import {TextColor} from "../../rendering/textColor";
import {UiButton} from "./uiButton";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {DEFAULT_NUMBER_MAX} from "../fields/uiNumberValue";
import type {UiNumberValue} from "../fields/uiNumberValue";

export class UiSlider extends UiNodeComponent implements UiNumberValue {
    static override readonly requires = [UiButton];

    public value = 0;
    public min = 0;
    public max = DEFAULT_NUMBER_MAX;
    public step = 1;
    public decimals = 0;
    public dragEnabled = true;
    public fillColor: TextColor = TextColor.DEFAULT;
    public trackColor: TextColor = TextColor.DEFAULT;
    public thumbColor: TextColor = TextColor.DEFAULT;
}
