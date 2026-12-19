import type {World} from "../../../engine/core";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {UI_DRAW_FONT_TEXT, UI_DRAW_IMAGE, UI_DRAW_PAINTER, UI_DRAW_TEXT, UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {backgroundColorOf, PixelRenderSettings} from "../../pixels/pixelRenderSettings";
import {commandKindsOf, UiCommandKindsDrawnElsewhere} from "../../pixels/uiCommandKindsDrawnElsewhere";
import type {UiCommandKindClaim} from "../../pixels/uiCommandKindsDrawnElsewhere";
import {UiGpuInstanceBuilder} from "../ui/uiGpuInstanceBuilder";
import {UI_GPU_INSTANCE_WORDS} from "../ui/uiGpuInstances";
import type {UiGpuInstanceWords} from "./uiGpuInstanceMutations";
import {rasterizeUiGpuInstances} from "./uiGpuReferenceRaster";

const ALPHA_BYTE = 3;
const GREEN_BYTE = 1;
const BLUE_BYTE = 2;

export const NOT_GPU_DRAWN_COMMAND_KINDS = commandKindsOf([UI_DRAW_TEXT, UI_DRAW_FONT_TEXT, UI_DRAW_IMAGE, UI_DRAW_PAINTER]);

const SHAPES_ONLY: UiCommandKindClaim = {claimedCommandKinds: () => NOT_GPU_DRAWN_COMMAND_KINDS};

export interface UiGpuShapeCapture {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly backgroundRgb: number;
    readonly expected: Uint8Array;
    readonly instances: UiGpuInstanceWords;
}

export function captureUiShapes(world: World): UiGpuShapeCapture {
    const resources = world.resources, claims = resources.getOrCreate(UiCommandKindsDrawnElsewhere), redraw = resources.getOrCreate(FrameRedraw);
    claims.add(SHAPES_ONLY);
    redraw.request();
    try {
        world.step();
    } finally {
        claims.remove(SHAPES_ONLY);
        redraw.request();
    }
    const framebuffer = resources.get(PixelFramebuffer), frame = framebuffer.toPixelFrame();
    const built = new UiGpuInstanceBuilder().build(resources.get(UiDrawList), framebuffer.widthPx, framebuffer.heightPx, framebuffer.pixelsPerScreenUnitX);
    return {
        widthPx: framebuffer.widthPx,
        heightPx: framebuffer.heightPx,
        backgroundRgb: backgroundColorOf(resources.tryGet(PixelRenderSettings)),
        expected: new Uint8Array(frame.rgba),
        instances: {words: built.words.slice(0, built.count * UI_GPU_INSTANCE_WORDS), count: built.count},
    };
}

export function referenceImageOf(capture: UiGpuShapeCapture, instances: UiGpuInstanceWords = capture.instances): Uint8Array {
    const rgba = new Uint8Array(capture.widthPx * capture.heightPx * RGBA_BYTES_PER_PIXEL), rgb = capture.backgroundRgb;
    for (let index = 0; index < rgba.length; index += RGBA_BYTES_PER_PIXEL) {
        rgba[index] = (rgb >> RED_SHIFT) & CHANNEL_MASK;
        rgba[index + GREEN_BYTE] = (rgb >> GREEN_SHIFT) & CHANNEL_MASK;
        rgba[index + BLUE_BYTE] = rgb & CHANNEL_MASK;
        rgba[index + ALPHA_BYTE] = CHANNEL_MAX;
    }
    rasterizeUiGpuInstances(instances.words, instances.count, rgba, capture.widthPx, capture.heightPx);
    return rgba;
}
