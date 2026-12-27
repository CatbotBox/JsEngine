import type {Color} from "../../../engine/rendering/color";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {
    UI_BOX_PAINT_BOTTOM_EDGE,
    UI_BOX_PAINT_LEFT_EDGE,
    UI_BOX_PAINT_NO_EDGES,
    UI_BOX_PAINT_RIGHT_EDGE,
    UI_BOX_PAINT_TOP_EDGE,
} from "../../../engine/ui/boxPaint/uiBoxPaintPlacement";
import type {UiBoxPaintSink} from "../../../engine/ui/boxPaint/uiBoxPaintPlacement";
import type {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {SQUARE_CORNER_RADIUS_PX} from "../../pixels/uiShapePlacement";
import {
    UI_GPU_ALL_EDGES,
    UI_GPU_EDGE_BOTTOM,
    UI_GPU_EDGE_LEFT,
    UI_GPU_EDGE_RIGHT,
    UI_GPU_EDGE_TOP,
    UI_GPU_FILL,
    UI_GPU_NO_ALPHA,
    UI_GPU_NO_EDGES,
    UI_GPU_ROUNDED_FILL,
    uiGpuAlphaOf,
    uiGpuColorOf,
} from "./uiGpuInstances";
import type {UiGpuInstances} from "./uiGpuInstances";

const EDGES: readonly (readonly [number, number])[] = [
    [UI_BOX_PAINT_LEFT_EDGE, UI_GPU_EDGE_LEFT],
    [UI_BOX_PAINT_TOP_EDGE, UI_GPU_EDGE_TOP],
    [UI_BOX_PAINT_RIGHT_EDGE, UI_GPU_EDGE_RIGHT],
    [UI_BOX_PAINT_BOTTOM_EDGE, UI_GPU_EDGE_BOTTOM],
];

function gpuEdgesOf(boxPaintEdges: number): number {
    let edges = UI_GPU_NO_EDGES;
    for (const [boxPaintEdge, gpuEdge] of EDGES) if ((boxPaintEdges & boxPaintEdge) !== UI_BOX_PAINT_NO_EDGES) edges |= gpuEdge;
    return edges;
}

export class UiBoxPaintGpuEncoder implements UiBoxPaintSink {
    public constructor(private readonly _instances: UiGpuInstances, private readonly _clip: SnappedUiRect) {
    }

    public fillBox(area: SnappedUiRect, radiusPx: number, rgb: Color, opacity: number): void {
        const alpha = uiGpuAlphaOf(opacity);
        if (alpha === UI_GPU_NO_ALPHA) return;
        const kind = radiusPx > SQUARE_CORNER_RADIUS_PX ? UI_GPU_ROUNDED_FILL : UI_GPU_FILL;
        this._instances.pushFill(kind, area.left, area.top, area.right, area.bottom, this._clip, uiGpuColorOf(rgb, alpha), radiusPx);
    }

    public outlineBox(area: SnappedUiRect, linePx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: Color): void {
        this._instances.pushOutline(UI_GPU_ALL_EDGES, area.left, area.top, area.right, area.bottom, this._clip, uiGpuColorOf(rgb, CHANNEL_MAX), linePx, outerRadiusPx, innerRadiusPx);
    }

    public edgeLines(area: SnappedUiRect, edges: number, linePx: number, rgb: Color): void {
        this._instances.pushOutline(gpuEdgesOf(edges), area.left, area.top, area.right, area.bottom, this._clip, uiGpuColorOf(rgb, CHANNEL_MAX), linePx, SQUARE_CORNER_RADIUS_PX, SQUARE_CORNER_RADIUS_PX);
    }
}
