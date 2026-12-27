import {NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {UiFocusScope} from "../input/uiFocusScope";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiOffset} from "../node/uiOffset";
import {UiSize} from "../node/uiSize";
import {UiSortOrder} from "../node/uiSortOrder";
import {UiWholeScreen} from "../node/uiWholeScreen";

export type UiPopupPlacement = "below" | "above" | "point" | "rightOf";

export const UI_POPUP_PLACEMENTS: Readonly<Record<"below" | "above", UiPopupPlacement>> = {below: "below", above: "above"};

export const UI_POPUP_SIDE_PLACEMENTS: Readonly<Record<"point" | "rightOf", UiPopupPlacement>> = {point: "point", rightOf: "rightOf"};

export const UI_POPUP_SORT_ORDER = 1_000_000;

export class UiPopup extends UiNodeComponent {
    static override readonly requires = [UiOffset, UiSize, UiFocusScope, UiSortOrder, UiWholeScreen];

    public anchor: Entity = NULL_ENTITY;
    public placement: UiPopupPlacement = UI_POPUP_PLACEMENTS.below;
    public pointX = 0;
    public pointY = 0;
    public parentPopup: Entity = NULL_ENTITY;
    public matchAnchorWidth = false;
    public dismissOnOutsidePress = true;
    public dismissOnEscape = true;
    public closing = false;
}
