import {UiLayout} from "../node/uiLayout";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {FIRST_ROW_INDEX} from "../list/uiRowIndex";
import {NOT_DRAGGABLE, UiTabsState} from "./uiTabsState";

export class UiTabs extends UiNodeComponent {
    static override readonly requires = [UiLayout, UiTabsState];

    public titles: string[] = [];
    public active = FIRST_ROW_INDEX;
    public closable = false;
    public dragKind = NOT_DRAGGABLE;
}

export type UiTabsView = Readonly<Omit<UiTabs, "titles">> & {readonly titles: readonly string[]};
