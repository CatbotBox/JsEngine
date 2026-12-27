import {UiButton} from "../controls/uiButton";
import {UiColorFieldState} from "./uiColorFieldState";
import {Color} from "../../rendering/color";
import {UiNodeComponent} from "../node/uiNodeComponent";

export const DEFAULT_COLOR_FIELD_VALUE: Color = Color.hex("#ffffff");

export class UiColorField extends UiNodeComponent {
    static override readonly requires = [UiButton, UiColorFieldState];

    public value: Color = DEFAULT_COLOR_FIELD_VALUE;
    public mixed = false;
}
