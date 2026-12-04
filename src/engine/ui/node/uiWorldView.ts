import {UiNodeComponent} from "./uiNodeComponent";
import type {UiWorldViewSource} from "./uiWorldViewSource";

export const UNSCALED_WORLD_VIEW = 1;

export class UiWorldView extends UiNodeComponent {
    public source: UiWorldViewSource | undefined = undefined;
    public pixelScale = UNSCALED_WORLD_VIEW;
}

export type ReadonlyUiWorldView = Readonly<Pick<UiWorldView, "source" | "pixelScale">>;

export function worldViewPixelScaleOf(view: ReadonlyUiWorldView): number {
    return Number.isFinite(view.pixelScale) ? Math.max(UNSCALED_WORLD_VIEW, Math.floor(view.pixelScale)) : UNSCALED_WORLD_VIEW;
}
