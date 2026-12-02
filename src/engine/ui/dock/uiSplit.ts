import type {UiDirection} from "../layout/flexStyle";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiSplitState} from "./uiSplitState";

export class UiSplit extends UiNodeComponent {
    static override readonly requires = [UiLayout, UiInteractable, UiSplitState];

    public axis: UiDirection = "row";
    public sizes: number[] = [];
    public minimums: number[] = [];
}

export type UiSplitView = Readonly<Omit<UiSplit, "sizes" | "minimums">> & {readonly sizes: readonly number[]; readonly minimums: readonly number[]};
