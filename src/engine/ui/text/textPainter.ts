import type {UiDrawList} from "../node/uiDrawList";
import type {UiPixelPaintTarget} from "../node/uiPixelPaintTarget";
import type {SnappedUiRect} from "../node/uiSnapping";

export interface UiTextPainter {
    paint(target: UiPixelPaintTarget, list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: Readonly<SnappedUiRect>, rgb: number, depth: number): void;
}
