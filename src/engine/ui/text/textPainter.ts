import type {UiDrawList} from "../node/uiDrawList";
import type {SnappedUiRect} from "../node/uiSnapping";

export interface UiTextPaintTarget {
    readonly widthPx: number;
    blendRgb(index: number, depth: number, rgb: number, alpha: number): void;
    markDrawn(leftPx: number, topPx: number, rightPx: number, bottomPx: number): void;
}

export interface UiTextPainter {
    paint(target: UiTextPaintTarget, list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: Readonly<SnappedUiRect>, rgb: number, depth: number): void;
}
