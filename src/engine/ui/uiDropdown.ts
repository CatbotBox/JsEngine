import {TextColor} from "../rendering/textColor";
import {UiButton} from "./uiButton";
import {NO_DROPDOWN_SELECTION} from "./uiDropdownSelection";
import {UiDropdownState} from "./uiDropdownState";
import {UiNodeComponent} from "./uiNodeComponent";

export class UiDropdown extends UiNodeComponent {
    static override readonly requires = [UiButton, UiDropdownState];

    public options: string[] = [];
    public selected = NO_DROPDOWN_SELECTION;
    public mixed = false;
    public indicatorColor: TextColor = TextColor.DEFAULT;
}
