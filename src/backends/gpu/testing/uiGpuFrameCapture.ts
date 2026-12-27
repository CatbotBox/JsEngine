import type {World} from "../../../engine/core";
import type {Color} from "../../../engine/rendering/color";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {isPixelFrame, RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import type {PixelFrame} from "../../pixels/pixelFrame";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {backgroundColorOf, PixelRenderSettings} from "../../pixels/pixelRenderSettings";
import {selectedUiGlyphSource} from "../../pixels/uiGlyphPlacement";
import {UiWorldViewPixelPainter} from "../../pixels/uiWorldViewPixelPainter";
import {magnifiedWorldViewPx, worldViewMagnificationOf} from "../../../engine/ui/node/uiWorldView";
import {UiGlyphAtlas} from "../ui/uiGlyphAtlas";
import {isUiGpuBoundTexture} from "../ui/uiGpuBatches";
import type {UiGpuBatchTexture, UiGpuTextureSource} from "../ui/uiGpuBatches";
import {UiGpuInstanceBuilder} from "../ui/uiGpuInstanceBuilder";
import {UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_INSTANCE_WORDS, UI_GPU_LINE, UI_GPU_WORLD_VIEW} from "../ui/uiGpuInstances";
import type {UiGpuPainterEncoder, UiGpuViewSink} from "../ui/uiGpuPainterEncoders";
import {UiGpuPainterTexture} from "../ui/uiGpuPainterTextures";
import {UiWorldViewGpuEncoder} from "../ui/uiWorldViewGpuEncoder";
import {visibleWorldViewOf} from "../uiWorldViewGpuPainter";
import {UiGpuAtlasMirror} from "./uiGpuAtlasMirror";
import {compareInk, glyphCellsOf} from "./uiGpuGlyphLookAlike";
import type {UiInkReport} from "./uiGpuGlyphLookAlike";
import {lineDisagreementsOf, slantedWireCellsOf} from "./uiGpuLineLookAlike";
import {compareLookAlike, lookAlikeMaskOf, UI_LOOK_ALIKE_TOLERANCE} from "./uiGpuLookAlike";
import type {UiLookAlikeReport} from "./uiGpuLookAlike";
import {decodeUiGpuInstance, rasterizeUiGpuInstances} from "./uiGpuReferenceRaster";
import type {UiGpuAtlasTexels, UiGpuInstanceWords} from "./uiGpuReferenceRaster";

const GREEN_BYTE = 1, BLUE_BYTE = 2, ALPHA_BYTE = 3;
const NO_EXTRA_ENCODERS: readonly UiGpuPainterEncoder[] = [];
const WORLD_VIEW_TEXTURES = new WeakMap<PixelFrame, UiGpuTextureSource>();

function worldViewTextureOf(frame: PixelFrame): UiGpuTextureSource {
    let texture = WORLD_VIEW_TEXTURES.get(frame);
    if (texture === undefined) {
        texture = {sizeX: frame.widthPx, sizeY: frame.heightPx, rgba: new Uint8Array(frame.rgba.buffer, frame.rgba.byteOffset, frame.rgba.length)};
        WORLD_VIEW_TEXTURES.set(frame, texture);
    }
    return texture;
}

export class UiWorldViewPixelsEncoder implements UiGpuPainterEncoder {
    public place(painter: UiDrawPainter, area: SnappedUiRect, clip: SnappedUiRect, sink: UiGpuViewSink): boolean {
        if (!(painter instanceof UiWorldViewPixelPainter)) return false;
        const view = painter.view, frame = view.source?.frame;
        if (!isPixelFrame(frame) || frame.rgba.byteOffset % RGBA_BYTES_PER_PIXEL !== 0) return true;
        const magnification = worldViewMagnificationOf(view), widthPx = magnifiedWorldViewPx(frame.widthPx, magnification), heightPx = magnifiedWorldViewPx(frame.heightPx, magnification);
        const extent = new SnappedUiRect().set(area.left, area.top, area.left + widthPx, area.top + heightPx);
        sink.placeViewTexture(worldViewTextureOf(frame), frame.widthPx, frame.heightPx, extent, visibleWorldViewOf(area, clip, widthPx, heightPx, new SnappedUiRect()));
        return true;
    }
}

export function uiGpuBuilderForPixelsWorld(encoders: readonly UiGpuPainterEncoder[] = NO_EXTRA_ENCODERS): UiGpuInstanceBuilder {
    return new UiGpuInstanceBuilder(new UiGlyphAtlas(), {encoders: [...encoders, new UiWorldViewPixelsEncoder(), new UiWorldViewGpuEncoder()]});
}

export interface UiGpuFrameCapture {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly backgroundRgb: Color;
    readonly expected: Uint8Array;
    readonly instances: UiGpuInstanceWords;
    readonly atlas: UiGpuAtlasTexels;
    readonly glyphAtlas: UiGlyphAtlas;
    readonly batches: number;
    readonly painterRepaints: number;
    readonly paintedInstances: ReadonlySet<number>;
}

export interface UiGpuFrameReport {
    readonly pixels: UiLookAlikeReport;
    readonly ink: UiInkReport;
    readonly wireInk: UiInkReport;
    readonly alike: boolean;
}

function copiedTexture(texture: UiGpuTextureSource): UiGpuTextureSource {
    return {sizeX: texture.sizeX, sizeY: texture.sizeY, rgba: texture.rgba.slice()};
}

function sampledTexture(textureOrNone: UiGpuBatchTexture | undefined): UiGpuTextureSource | undefined {
    return isUiGpuBoundTexture(textureOrNone) ? undefined : textureOrNone;
}

function samplesTexture(kind: number): boolean {
    return kind === UI_GPU_IMAGE || kind === UI_GPU_WORLD_VIEW;
}

function paintedInstancesOf(builder: UiGpuInstanceBuilder): Set<number> {
    const {instances, batches} = builder, painted = new Set<number>();
    for (let batch = 0; batch < batches.count; batch++) {
        if (!(batches.textureOf(batch) instanceof UiGpuPainterTexture)) continue;
        for (let index = batches.firstInstanceOf(batch); index < batches.endOf(batch, instances.count); index++) {
            if (decodeUiGpuInstance(instances.words, index).kind === UI_GPU_IMAGE) painted.add(index);
        }
    }
    return painted;
}

function instanceTexturesOf(builder: UiGpuInstanceBuilder): (UiGpuTextureSource | undefined)[] {
    const {instances, batches} = builder, textures: (UiGpuTextureSource | undefined)[] = new Array(instances.count).fill(undefined);
    const copies = new Map<UiGpuTextureSource, UiGpuTextureSource>();
    for (let batch = 0; batch < batches.count; batch++) {
        const texture = sampledTexture(batches.textureOf(batch));
        if (texture === undefined) continue;
        const copy = copies.get(texture) ?? copiedTexture(texture);
        copies.set(texture, copy);
        for (let index = batches.firstInstanceOf(batch); index < batches.endOf(batch, instances.count); index++) {
            if (samplesTexture(decodeUiGpuInstance(instances.words, index).kind)) textures[index] = copy;
        }
    }
    return textures;
}

function stepRedrawn(world: World): void {
    world.resources.getOrCreate(FrameRedraw).request();
    world.step();
}

export function captureUiGpuFrame(world: World): UiGpuFrameCapture {
    const resources = world.resources;
    stepRedrawn(world);
    const framebuffer = resources.get(PixelFramebuffer), frame = framebuffer.toPixelFrame(), builder = uiGpuBuilderForPixelsWorld();
    const built = builder.build(resources.get(UiDrawList), framebuffer.widthPx, framebuffer.heightPx, framebuffer.pixelsPerScreenUnitX, selectedUiGlyphSource(world, new PixelFontGlyphSource()));
    return {
        widthPx: framebuffer.widthPx,
        heightPx: framebuffer.heightPx,
        backgroundRgb: backgroundColorOf(resources.tryGet(PixelRenderSettings)),
        expected: new Uint8Array(frame.rgba),
        instances: {words: built.words.slice(0, built.count * UI_GPU_INSTANCE_WORDS), count: built.count, textures: instanceTexturesOf(builder)},
        atlas: new UiGpuAtlasMirror().mirror(builder.atlas),
        glyphAtlas: builder.atlas,
        batches: builder.batches.count,
        painterRepaints: builder.painterTextures.repaints,
        paintedInstances: paintedInstancesOf(builder),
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
    rasterizeUiGpuInstances(instances, capture.atlas, rgba, capture.widthPx, capture.heightPx);
    return rgba;
}

export function withoutKind(instances: UiGpuInstanceWords, kind: number): UiGpuInstanceWords {
    const kept: number[] = [];
    for (let index = 0; index < instances.count; index++) {
        if (decodeUiGpuInstance(instances.words, index).kind !== kind) kept.push(index);
    }
    const words = new Uint32Array(kept.length * UI_GPU_INSTANCE_WORDS);
    kept.forEach((index, at) => words.set(instances.words.subarray(index * UI_GPU_INSTANCE_WORDS, (index + 1) * UI_GPU_INSTANCE_WORDS), at * UI_GPU_INSTANCE_WORDS));
    return {words, count: kept.length, textures: kept.map(index => instances.textures[index])};
}

export function lookAlikeReportOf(capture: UiGpuFrameCapture, instances: UiGpuInstanceWords = capture.instances): UiGpuFrameReport {
    return lookAlikeReportOfImage(capture, referenceImageOf(capture, instances));
}

export function lookAlikeReportOfImage(capture: UiGpuFrameCapture, actual: Uint8Array): UiGpuFrameReport {
    const {widthPx, heightPx} = capture;
    const built = capture.instances, mask = lookAlikeMaskOf(built, widthPx, heightPx, UI_LOOK_ALIKE_TOLERANCE.edgeBandPx);
    const pixels = compareLookAlike(capture.expected, actual, widthPx, heightPx, mask);
    const glyphCells = glyphCellsOf(built.words, built.count, widthPx, heightPx), lineDisagreements = lineDisagreementsOf(built.words, built.count, widthPx, heightPx);
    const ink = compareInk(capture.expected, actual, referenceImageOf(capture, withoutKind(built, UI_GPU_GLYPH)), glyphCells, widthPx, lineDisagreements);
    const wireInk = compareInk(capture.expected, actual, referenceImageOf(capture, withoutKind(built, UI_GPU_LINE)), slantedWireCellsOf(built.words, built.count, widthPx, heightPx), widthPx);
    return {pixels, ink, wireInk, alike: pixels.alike && ink.inkMismatches === 0 && wireInk.inkMismatches === 0};
}
