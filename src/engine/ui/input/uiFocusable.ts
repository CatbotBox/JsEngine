import {UiNodeComponent} from "../node/uiNodeComponent";

export const TREE_ORDER_TAB_INDEX = 0;

export class UiFocusable extends UiNodeComponent {
    public tabIndex = TREE_ORDER_TAB_INDEX;
    public focusOnClick = true;
}
