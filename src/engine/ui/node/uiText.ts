import {UiNodeComponent} from "./uiNodeComponent";
import {TextColor} from "../../rendering/textColor";
import type {FlexFormattedText, FlexTextContent, UiTextAlign, UiTextOverflow, UiTextWrap} from "../layout/flexStyle";

export class UiText extends UiNodeComponent implements FlexTextContent {
    public text = "";
    public formatted: FlexFormattedText | undefined;
    public foreground: TextColor = TextColor.DEFAULT;
    public background: TextColor = TextColor.DEFAULT;
    public wrap: UiTextWrap = "none";
    public overflow: UiTextOverflow = "clip";
    public alignX: UiTextAlign = "start";
    public leadingColumns = 0;
    public trailingColumns = 0;
}
