import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {UI_DRAW_BORDER, UI_DRAW_CARET, UI_DRAW_FILL} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {commandKindsOf, includesCommandKind} from "../../pixels/uiCommandKindsDrawnElsewhere";
import {commandUnitWidthPx, snapCommandClip, snapCommandRect, unitHeightPxOf} from "../../pixels/uiCommandSnapping";
import {placeUiShape, SQUARE_CORNER_RADIUS_PX} from "../../pixels/uiShapePlacement";
import type {UiShapeSink} from "../../pixels/uiShapePlacement";
import {UI_GPU_ALL_EDGES, UI_GPU_FILL, UI_GPU_ROUNDED_FILL, uiGpuColorOf, UiGpuInstances} from "./uiGpuInstances";

function coversPixels(left: number, top: number, right: number, bottom: number): boolean {
    return left < right && top < bottom;
}

export class UiGpuInstanceBuilder implements UiShapeSink {
    public readonly drawnCommandKinds = commandKindsOf([UI_DRAW_FILL, UI_DRAW_BORDER, UI_DRAW_CARET]);
    public readonly instances = new UiGpuInstances();
    private readonly _clip = new SnappedUiRect();
    private readonly _rect = new SnappedUiRect();

    public build(list: UiDrawList, widthPx: number, heightPx: number, pixelsPerScreenUnitX: number): UiGpuInstances {
        this.instances.clear();
        const kinds = list.kinds, drawnKinds = this.drawnCommandKinds;
        for (let command = 0; command < list.count; command++) {
            if (!includesCommandKind(drawnKinds, kinds[command])) continue;
            const unitWidthPx = commandUnitWidthPx(list, command, pixelsPerScreenUnitX);
            const unitHeightPx = unitHeightPxOf(unitWidthPx);
            const clip = snapCommandClip(list, command, unitWidthPx, unitHeightPx, widthPx, heightPx, this._clip);
            if (!coversPixels(clip.left, clip.top, clip.right, clip.bottom)) continue;
            placeUiShape(list, command, snapCommandRect(list, command, unitWidthPx, unitHeightPx, this._rect), unitWidthPx, unitHeightPx, this);
        }
        return this.instances;
    }

    public fillShape(left: number, top: number, right: number, bottom: number, cornerRadiusPx: number, rgb: number): void {
        if (!this.showsAny(left, top, right, bottom)) return;
        const kind = cornerRadiusPx > SQUARE_CORNER_RADIUS_PX ? UI_GPU_ROUNDED_FILL : UI_GPU_FILL;
        this.instances.pushFill(kind, left, top, right, bottom, this._clip, uiGpuColorOf(rgb, CHANNEL_MAX), cornerRadiusPx);
    }

    public outlineShape(left: number, top: number, right: number, bottom: number, thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: number): void {
        if (!this.showsAny(left, top, right, bottom)) return;
        this.instances.pushOutline(UI_GPU_ALL_EDGES, left, top, right, bottom, this._clip, uiGpuColorOf(rgb, CHANNEL_MAX), thicknessPx, outerRadiusPx, innerRadiusPx);
    }

    private showsAny(left: number, top: number, right: number, bottom: number): boolean {
        const clip = this._clip;
        return coversPixels(Math.max(left, clip.left), Math.max(top, clip.top), Math.min(right, clip.right), Math.min(bottom, clip.bottom));
    }
}
