import type {System} from "../../engine/core/system";
import type {PixelFrameArea} from "./pixelFrame";

export interface PartialRedrawPass {
    changedAreaSinceLastFrame(widthPx: number, heightPx: number, pixelsPerScreenUnitX: number): PixelFrameArea | undefined;
}

export const NOTHING_CHANGED: PixelFrameArea = {left: 0, top: 0, right: 0, bottom: 0};

export function isPartialRedrawPass(system: System): system is System & PartialRedrawPass {
    return typeof (system as Partial<PartialRedrawPass>).changedAreaSinceLastFrame === "function";
}
