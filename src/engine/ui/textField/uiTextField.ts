import {TextColor} from "../../rendering/textColor";
import type {FlexFieldContent} from "../layout/flexStyle";
import {UNLIMITED_LENGTH} from "../text/textLength";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiTextFieldState} from "./uiTextFieldState";

export class UiTextField extends UiNodeComponent implements FlexFieldContent {
    static override readonly requires = [...UiNodeComponent.requires, UiTextFieldState];

    public text = "";
    public placeholder = "";
    public maxLength = UNLIMITED_LENGTH;
    public selectOnFocus = true;
    public foreground: TextColor = TextColor.DEFAULT;
    public placeholderColor: TextColor = TextColor.BRIGHT_BLACK;
    public selectionBackground: TextColor = TextColor.BLUE;
    public caretColor: TextColor = TextColor.WHITE;
}
