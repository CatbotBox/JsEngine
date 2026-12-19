import type {World} from "../../../engine/core";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {UI_DRAW_IMAGE, UI_DRAW_PAINTER, UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {backgroundColorOf, PixelRenderSettings} from "../../pixels/pixelRenderSettings";
import {commandKindsOf, UiCommandKindsDrawnElsewhere} from "../../pixels/uiCommandKindsDrawnElsewhere";
import type {UiCommandKindClaim} from "../../pixels/uiCommandKindsDrawnElsewhere";
import {selectedUiGlyphSource} from "../../pixels/uiGlyphPlacement";
import type {UiGlyphAtlas} from "../ui/uiGlyphAtlas";
import {UiGpuInstanceBuilder} from "../ui/uiGpuInstanceBuilder";
import {UI_GPU_GLYPH, UI_GPU_INSTANCE_WORDS} from "../ui/uiGpuInstances";
import {UiGpuAtlasMirror} from "./uiGpuAtlasMirror";
import {compareInk, glyphCellsOf} from "./uiGpuGlyphLookAlike";
import type {UiInkReport} from "./uiGpuGlyphLookAlike";
import type {UiGpuInstanceWords} from "./uiGpuInstanceMutations";
import {compareLookAlike, softCornerMaskOf, UI_LOOK_ALIKE_TOLERANCE} from "./uiGpuLookAlike";
import type {UiLookAlikeReport} from "./uiGpuLookAlike";
import {decodeUiGpuInstance, rasterizeUiGpuInstances} from "./uiGpuReferenceRaster";
import type {UiGpuAtlasTexels} from "./uiGpuReferenceRaster";

const GREEN_BYTE = 1, BLUE_BYTE = 2, ALPHA_BYTE = 3;

export const NOT_GPU_DRAWN_COMMAND_KINDS = commandKindsOf([UI_DRAW_IMAGE, UI_DRAW_PAINTER]);

const GPU_DRAWN_KINDS_ONLY: UiCommandKindClaim = {claimedCommandKinds: () => NOT_GPU_DRAWN_COMMAND_KINDS};

export interface UiGpuFrameCapture {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly backgroundRgb: number;
    readonly expected: Uint8Array;
    readonly instances: UiGpuInstanceWords;
    readonly atlas: UiGpuAtlasTexels;
    readonly glyphAtlas: UiGlyphAtlas;
}

export interface UiGpuFrameReport {
    readonly pixels: UiLookAlikeReport;
    readonly ink: UiInkReport;
    readonly alike: boolean;
}

export function captureUiGpuFrame(world: World): UiGpuFrameCapture {
    const resources = world.resources, claims = resources.getOrCreate(UiCommandKindsDrawnElsewhere), redraw = resources.getOrCreate(FrameRedraw);
    claims.add(GPU_DRAWN_KINDS_ONLY);
    redraw.request();
    try {
        world.step();
    } finally {
        claims.remove(GPU_DRAWN_KINDS_ONLY);
        redraw.request();
    }
    const framebuffer = resources.get(PixelFramebuffer), frame = framebuffer.toPixelFrame(), builder = new UiGpuInstanceBuilder();
    const built = builder.build(resources.get(UiDrawList), framebuffer.widthPx, framebuffer.heightPx, framebuffer.pixelsPerScreenUnitX, selectedUiGlyphSource(world, new PixelFontGlyphSource()));
    return {
        widthPx: framebuffer.widthPx,
        heightPx: framebuffer.heightPx,
        backgroundRgb: backgroundColorOf(resources.tryGet(PixelRenderSettings)),
        expected: new Uint8Array(frame.rgba),
        instances: {words: built.words.slice(0, built.count * UI_GPU_INSTANCE_WORDS), count: built.count},
        atlas: new UiGpuAtlasMirror().mirror(builder.atlas),
        glyphAtlas: builder.atlas,
    };
}

export function referenceImageOf(capture: UiGpuFrameCapture, instances: UiGpuInstanceWords = capture.instances): Uint8Array {
    const rgba = new Uint8Array(capture.widthPx * capture.heightPx * RGBA_BYTES_PER_PIXEL), rgb = capture.backgroundRgb;
    for (let index = 0; index < rgba.length; index += RGBA_BYTES_PER_PIXEL) {
        rgba[index] = (rgb >> RED_SHIFT) & CHANNEL_MASK;
        rgba[index + GREEN_BYTE] = (rgb >> GREEN_SHIFT) & CHANNEL_MASK;
        rgba[index + BLUE_BYTE] = rgb & CHANNEL_MASK;
        rgba[index + ALPHA_BYTE] = CHANNEL_MAX;
    }
    rasterizeUiGpuInstances(instances.words, instances.count, capture.atlas, rgba, capture.widthPx, capture.heightPx);
    return rgba;
}

export function withoutGlyphs(instances: UiGpuInstanceWords): UiGpuInstanceWords {
    const kept: number[] = [];
    for (let index = 0; index < instances.count; index++) {
        if (decodeUiGpuInstance(instances.words, index).kind !== UI_GPU_GLYPH) kept.push(index);
    }
    const words = new Uint32Array(kept.length * UI_GPU_INSTANCE_WORDS);
    kept.forEach((index, at) => words.set(instances.words.subarray(index * UI_GPU_INSTANCE_WORDS, (index + 1) * UI_GPU_INSTANCE_WORDS), at * UI_GPU_INSTANCE_WORDS));
    return {words, count: kept.length};
}

export function lookAlikeReportOf(capture: UiGpuFrameCapture, instances: UiGpuInstanceWords = capture.instances): UiGpuFrameReport {
    const {widthPx, heightPx} = capture;
    const softMask = softCornerMaskOf(instances.words, instances.count, widthPx, heightPx, UI_LOOK_ALIKE_TOLERANCE.edgeBandPx);
    const actual = referenceImageOf(capture, instances);
    const pixels = compareLookAlike(capture.expected, actual, widthPx, heightPx, softMask);
    const background = referenceImageOf(capture, withoutGlyphs(capture.instances));
    const ink = compareInk(capture.expected, actual, background, glyphCellsOf(capture.instances.words, capture.instances.count, widthPx, heightPx), widthPx);
    return {pixels, ink, alike: pixels.alike && ink.inkMismatches === 0};
}
