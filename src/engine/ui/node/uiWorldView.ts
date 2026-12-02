import {UiNodeComponent} from "./uiNodeComponent";
import type {UiWorldViewSource} from "./uiWorldViewSource";

export class UiWorldView extends UiNodeComponent {
    public source: UiWorldViewSource | undefined = undefined;
}

export type ReadonlyUiWorldView = Readonly<Pick<UiWorldView, "source">>;
