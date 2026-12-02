import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiBox} from "../node/uiBox";
import {UiFocusable} from "../input/uiFocusable";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiText} from "../node/uiText";

export const INHERIT_THEME_BORDER = "inherit";

export type UiButtonBorder = UiBorderStyle | typeof INHERIT_THEME_BORDER;

export const UI_BUTTON_BORDERS: Readonly<Record<UiButtonBorder, UiButtonBorder>> = {inherit: INHERIT_THEME_BORDER, none: "none", single: "single", double: "double", thick: "thick"};

export class UiButton extends UiNodeComponent {
    static override readonly requires = [UiBox, UiText, UiLayout, UiInteractable, UiFocusable];

    public foreground: TextColor = TextColor.DEFAULT;
    public disabledForeground: TextColor = TextColor.DEFAULT;
    public background: TextColor = TextColor.DEFAULT;
    public hoveredBackground: TextColor = TextColor.DEFAULT;
    public pressedBackground: TextColor = TextColor.DEFAULT;
    public focusedBackground: TextColor = TextColor.DEFAULT;
    public disabledBackground: TextColor = TextColor.DEFAULT;
    public border: UiButtonBorder = INHERIT_THEME_BORDER;
    public borderColor: TextColor = TextColor.DEFAULT;
    public hoveredBorderColor: TextColor = TextColor.DEFAULT;
    public pressedBorderColor: TextColor = TextColor.DEFAULT;
    public focusedBorderColor: TextColor = TextColor.DEFAULT;
    public disabledBorderColor: TextColor = TextColor.DEFAULT;
    public cornerRadius: number | undefined = undefined;
    public paddingX: number | undefined = undefined;
    public paddingY: number | undefined = undefined;
}
