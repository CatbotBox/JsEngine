import type {Rgb} from "../scene/fieldTypeAliases";
import {UiButton} from "./uiButton";
import {UiColorFieldState} from "./uiColorFieldState";
import {UiNodeComponent} from "./uiNodeComponent";

export const DEFAULT_COLOR_FIELD_VALUE: Rgb = 0xFFFFFF;

export class UiColorField extends UiNodeComponent {
    static override readonly requires = [UiButton, UiColorFieldState];

    public value: Rgb = DEFAULT_COLOR_FIELD_VALUE;
    public mixed = false;
}
