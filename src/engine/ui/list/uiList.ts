import {TextColor} from "../../rendering/textColor";
import type {PrefabAsset} from "../../scene/prefabAsset";
import {UiFocusable} from "../input/uiFocusable";
import {UiInteractable} from "../input/uiInteractable";
import {UiListSelection} from "./uiListSelection";
import {UiListState} from "./uiListState";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiScroll} from "../node/uiScroll";

export type UiListSelectionMode = "none" | "single" | "multi";

export const UI_LIST_SELECTION_MODES: Readonly<Record<UiListSelectionMode, UiListSelectionMode>> = {none: "none", single: "single", multi: "multi"};

export const DEFAULT_LIST_ROW_HEIGHT_UNITS = 1;
export const DEFAULT_LIST_OVERSCAN_ROWS = 2;

export class UiList extends UiNodeComponent {
    static override readonly requires = [UiScroll, UiInteractable, UiFocusable, UiListSelection, UiListState];

    public rowCount = 0;
    public rowHeight = DEFAULT_LIST_ROW_HEIGHT_UNITS;
    public rowPrefab: PrefabAsset | undefined = undefined;
    public overscanRows = DEFAULT_LIST_OVERSCAN_ROWS;
    public selection: UiListSelectionMode = UI_LIST_SELECTION_MODES.single;
    public rowForeground: TextColor = TextColor.DEFAULT;
    public rowBackground: TextColor = TextColor.DEFAULT;
    public hoveredRowBackground: TextColor = TextColor.DEFAULT;
    public selectedRowForeground: TextColor = TextColor.DEFAULT;
    public selectedRowBackground: TextColor = TextColor.DEFAULT;
    public focusedSelectedRowForeground: TextColor = TextColor.DEFAULT;
    public focusedSelectedRowBackground: TextColor = TextColor.DEFAULT;
    public cursorRowForeground: TextColor = TextColor.DEFAULT;
    public cursorRowBackground: TextColor = TextColor.DEFAULT;
}
