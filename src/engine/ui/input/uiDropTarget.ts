import {Component} from "../../core";
import {UiInteractable} from "./uiInteractable";

export type UiDropZoneMode = "onto" | "edges" | "all";

export const UI_DROP_ZONE_MODES: Readonly<Record<UiDropZoneMode, UiDropZoneMode>> = {onto: "onto", edges: "edges", all: "all"};

export class UiDropTarget extends Component {
    static readonly requires = [UiInteractable];

    public accepts: string[] = [];
    public zones: UiDropZoneMode = UI_DROP_ZONE_MODES.all;
    public indicator = true;
}
