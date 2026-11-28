import {NULL_ENTITY} from "../core";
import type {Entity} from "../core";
import {UiFocusScope} from "./uiFocusScope";
import {UiNodeComponent} from "./uiNodeComponent";
import {UiOffset} from "./uiOffset";
import {UiSize} from "./uiSize";
import {UiSortOrder} from "./uiSortOrder";

export type UiPopupPlacement = "below" | "above";

export const UI_POPUP_PLACEMENTS: Readonly<Record<UiPopupPlacement, UiPopupPlacement>> = {below: "below", above: "above"};

export const UI_POPUP_SORT_ORDER = 1_000_000;

export class UiPopup extends UiNodeComponent {
    static override readonly requires = [UiOffset, UiSize, UiFocusScope, UiSortOrder];

    public anchor: Entity = NULL_ENTITY;
    public placement: UiPopupPlacement = UI_POPUP_PLACEMENTS.below;
    public matchAnchorWidth = false;
    public dismissOnOutsidePress = true;
    public dismissOnEscape = true;
    public closing = false;
}
