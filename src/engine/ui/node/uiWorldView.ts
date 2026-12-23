import {UiNodeComponent} from "./uiNodeComponent";
import type {UiWorldViewSource} from "./uiWorldViewSource";

export const UNSCALED_WORLD_VIEW = 1;
export const UNZOOMED_WORLD_VIEW = 1;

export class UiWorldView extends UiNodeComponent {
    public source: UiWorldViewSource | undefined = undefined;
    public pixelScale = UNSCALED_WORLD_VIEW;
    public zoom = UNZOOMED_WORLD_VIEW;
}

export type ReadonlyUiWorldView = Readonly<Pick<UiWorldView, "source" | "pixelScale" | "zoom">>;

export function worldViewPixelScaleOf(view: ReadonlyUiWorldView): number {
    return Number.isFinite(view.pixelScale) ? Math.max(UNSCALED_WORLD_VIEW, Math.floor(view.pixelScale)) : UNSCALED_WORLD_VIEW;
}

export function worldViewMagnificationOf(view: ReadonlyUiWorldView): number {
    const zoom = Number.isFinite(view.zoom) && view.zoom > 0 ? view.zoom : UNZOOMED_WORLD_VIEW;
    return worldViewPixelScaleOf(view) * zoom;
}

export function magnifiedWorldViewPx(framePx: number, magnification: number): number {
    return Math.max(Math.sign(framePx), Math.round(framePx * magnification));
}

export class UiWorldViewShownFrame {
    private _source: UiWorldViewSource | undefined;
    private _frame: unknown;
    private _frameNumber = 0;
    private _pixelScale = UNSCALED_WORLD_VIEW;
    private _zoom = UNZOOMED_WORLD_VIEW;
    private _version = 0;

    public versionOf(view: ReadonlyUiWorldView): number {
        const source = view.source, frame = source?.frame, frameNumber = source?.frameNumber ?? 0;
        if (source === this._source && frame === this._frame && frameNumber === this._frameNumber && view.pixelScale === this._pixelScale && view.zoom === this._zoom) return this._version;
        this._source = source;
        this._frame = frame;
        this._frameNumber = frameNumber;
        this._pixelScale = view.pixelScale;
        this._zoom = view.zoom;
        return ++this._version;
    }
}
