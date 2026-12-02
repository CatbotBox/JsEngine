import {TextColor} from "../../rendering/textColor";
import {UiBlocksGameInput} from "../input/uiBlocksGameInput";
import {UiBox} from "../node/uiBox";
import {INHERIT_THEME_BORDER} from "../controls/uiButton";
import type {UiButtonBorder} from "../controls/uiButton";
import {UiFocusable} from "../input/uiFocusable";
import {UiFocusScope} from "../input/uiFocusScope";
import {UiHitTest} from "../input/uiHitTest";
import {UiLayout} from "../node/uiLayout";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiSortOrder} from "../node/uiSortOrder";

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
