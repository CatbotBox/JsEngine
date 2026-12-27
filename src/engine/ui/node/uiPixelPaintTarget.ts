import type {World} from "../../core";
import type {Color} from "../../rendering/color";
import {activeRenderBackend} from "../../rendering/renderBackend";
import type {RenderBackendKind} from "../../rendering/renderBackend";

export interface UiPixelPaintTarget {
    readonly widthPx: number;
    blendRgb(index: number, depth: number, rgb: Color, alpha: number): void;
    markDrawn(leftPx: number, topPx: number, rightPx: number, bottomPx: number): void;
}

export const UI_PIXEL_DEPTH = -Infinity;

const PIXEL_TARGET_BACKENDS: readonly RenderBackendKind[] = ["pixels", "gpu"];

export function paintsUiPixels(world: World): boolean {
    const backend = activeRenderBackend(world);
    return backend !== undefined && PIXEL_TARGET_BACKENDS.includes(backend);
}
