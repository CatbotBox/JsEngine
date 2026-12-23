import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {magnifiedWorldViewPx, UiWorldViewShownFrame, worldViewMagnificationOf} from "../../engine/ui/node/uiWorldView";
import type {ReadonlyUiWorldView} from "../../engine/ui/node/uiWorldView";
import type {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import {isGpuWorldViewFrame} from "./gpuWorldViewFrame";
import type {GpuWorldViewFrame} from "./gpuWorldViewFrame";

export interface GpuWorldViewPlacement {
    readonly view: object;
    readonly frame: GpuWorldViewFrame;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly leftPx: number;
    readonly topPx: number;
    readonly visibleLeftPx: number;
    readonly visibleTopPx: number;
    readonly visibleRightPx: number;
    readonly visibleBottomPx: number;
}

export function visibleWorldViewOf(area: SnappedUiRect, clip: SnappedUiRect, widthPx: number, heightPx: number, visible: SnappedUiRect): SnappedUiRect {
    return visible.set(
        Math.max(area.left, clip.left),
        Math.max(area.top, clip.top),
        Math.min(area.right, clip.right, area.left + widthPx),
        Math.min(area.bottom, clip.bottom, area.top + heightPx),
    );
}

export class UiWorldViewGpuPainter implements UiDrawPainter {
    private readonly _shown = new UiWorldViewShownFrame();
    private readonly _visible = new SnappedUiRect();

    public constructor(private readonly _view: ReadonlyUiWorldView, private readonly _drawer: UiWorldViewDrawer) {
    }

    public contentVersion(): number {
        return this._shown.versionOf(this._view);
    }

    public paint(): void {
    }

    public placedView(area: SnappedUiRect, clip: SnappedUiRect): GpuWorldViewPlacement | undefined {
        const view = this._view, source = view.source;
        if (source === undefined) return undefined;
        this._drawer.painted(view, area.right - area.left, area.bottom - area.top);
        const frame = source.frame;
        if (!isGpuWorldViewFrame(frame)) return undefined;
        const magnification = worldViewMagnificationOf(view);
        const widthPx = magnifiedWorldViewPx(frame.widthPx, magnification), heightPx = magnifiedWorldViewPx(frame.heightPx, magnification);
        const visible = visibleWorldViewOf(area, clip, widthPx, heightPx, this._visible);
        source.frameShown();
        if (visible.isEmpty) return undefined;
        return {
            view, frame, widthPx, heightPx, leftPx: area.left, topPx: area.top, visibleLeftPx: visible.left, visibleTopPx: visible.top, visibleRightPx: visible.right, visibleBottomPx: visible.bottom,
        };
    }
}
