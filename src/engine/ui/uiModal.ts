import {TextColor} from "../rendering/textColor";
import {UiBlocksGameInput} from "./uiBlocksGameInput";
import {UiBox} from "./uiBox";
import {INHERIT_THEME_BORDER} from "./uiButton";
import type {UiButtonBorder} from "./uiButton";
import {UiFocusable} from "./uiFocusable";
import {UiFocusScope} from "./uiFocusScope";
import {UiHitTest} from "./uiHitTest";
import {UiLayout} from "./uiLayout";
import {UiNodeComponent} from "./uiNodeComponent";
import {UiSortOrder} from "./uiSortOrder";

export class UiModal extends UiNodeComponent {
    static override readonly requires = [UiBox, UiLayout, UiFocusScope, UiFocusable, UiSortOrder, UiBlocksGameInput, UiHitTest];

    public dismissOnEscape = true;
    public dismissOnBackdropPress = false;
    public backdropFromTheme = true;
    public backdrop: TextColor = TextColor.DEFAULT;
    public background: TextColor = TextColor.DEFAULT;
    public border: UiButtonBorder = INHERIT_THEME_BORDER;
    public borderColor: TextColor = TextColor.DEFAULT;
    public cornerRadius: number | undefined = undefined;
    public paddingX: number | undefined = undefined;
    public paddingY: number | undefined = undefined;
    public gap: number | undefined = undefined;
    public closing = false;
}
