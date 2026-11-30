import type {UiDirection} from "./layout/flexStyle";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {UiNodeComponent} from "./uiNodeComponent";
import {UiSplitState} from "./uiSplitState";

export class UiSplit extends UiNodeComponent {
    static override readonly requires = [UiLayout, UiInteractable, UiSplitState];

    public axis: UiDirection = "row";
    public sizes: number[] = [];
    public minimums: number[] = [];
}

export type UiSplitView = Readonly<Omit<UiSplit, "sizes" | "minimums">> & {readonly sizes: readonly number[]; readonly minimums: readonly number[]};
