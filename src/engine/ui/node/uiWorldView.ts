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

export class UiWorldViewShownFrame {
    private _source: UiWorldViewSource | undefined;
    private _frame: unknown;
    private _frameNumber = 0;
    private _pixelScale = UNSCALED_WORLD_VIEW;
    private _version = 0;

    public versionOf(view: ReadonlyUiWorldView): number {
        const source = view.source, frame = source?.frame, frameNumber = source?.frameNumber ?? 0;
        if (source === this._source && frame === this._frame && frameNumber === this._frameNumber && view.pixelScale === this._pixelScale) return this._version;
        this._source = source;
        this._frame = frame;
        this._frameNumber = frameNumber;
        this._pixelScale = view.pixelScale;
        return ++this._version;
    }
}
