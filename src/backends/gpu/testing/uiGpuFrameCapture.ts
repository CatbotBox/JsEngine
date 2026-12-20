import type {World} from "../../../engine/core";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {UI_DRAW_PAINTER, UiDrawList} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {backgroundColorOf, PixelRenderSettings} from "../../pixels/pixelRenderSettings";
import {commandKindsOf, UiCommandKindsDrawnElsewhere} from "../../pixels/uiCommandKindsDrawnElsewhere";
import type {UiCommandKindClaim} from "../../pixels/uiCommandKindsDrawnElsewhere";
import {commandUnitWidthPx, snapCommandClip, snapCommandRect, unitHeightPxOf} from "../../pixels/uiCommandSnapping";
import {selectedUiGlyphSource} from "../../pixels/uiGlyphPlacement";
import {pixelOfRgb, PIXEL_RGB_BITS} from "../../pixels/pixelPacking";
import {UiWorldViewPixelPainter} from "../../pixels/uiWorldViewPixelPainter";
import {UiGlyphAtlas} from "../ui/uiGlyphAtlas";
import type {UiGpuTextureSource} from "../ui/uiGpuBatches";
import {staysOnCpuOverlay} from "../ui/uiGpuCpuOverlayPainters";
import {UiGpuInstanceBuilder} from "../ui/uiGpuInstanceBuilder";
import {UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_INSTANCE_WORDS, UI_GPU_LINE} from "../ui/uiGpuInstances";
import {UiGpuPainterTexture} from "../ui/uiGpuPainterTextures";
import {UiGpuAtlasMirror} from "./uiGpuAtlasMirror";
import {compareInk, glyphCellsOf} from "./uiGpuGlyphLookAlike";
import type {UiInkReport} from "./uiGpuGlyphLookAlike";
import {lineDisagreementsOf, slantedWireCellsOf} from "./uiGpuLineLookAlike";
import {compareLookAlike, lookAlikeMaskOf, UI_LOOK_ALIKE_TOLERANCE} from "./uiGpuLookAlike";
import type {UiLookAlikeReport} from "./uiGpuLookAlike";
import {decodeUiGpuInstance, rasterizeUiGpuInstances} from "./uiGpuReferenceRaster";
import type {UiGpuAtlasTexels, UiGpuInstanceWords} from "./uiGpuReferenceRaster";

const GREEN_BYTE = 1, BLUE_BYTE = 2, ALPHA_BYTE = 3;
const PAINTER_KINDS = commandKindsOf([UI_DRAW_PAINTER]);
const NO_PIXELS = 0;
const OVERLAY = 1;

export function staysOnPixelsCpuOverlay(painterOrNone: UiDrawPainter | undefined): boolean {
    return staysOnCpuOverlay(painterOrNone) || painterOrNone instanceof UiWorldViewPixelPainter;
}

export function uiGpuBuilderForPixelsWorld(): UiGpuInstanceBuilder {
    return new UiGpuInstanceBuilder(new UiGlyphAtlas(), staysOnPixelsCpuOverlay);
}

const CPU_OVERLAY_PAINTERS_ELSEWHERE: UiCommandKindClaim = {claimedCommandKinds: () => PAINTER_KINDS, claimsPainter: staysOnPixelsCpuOverlay};

export interface UiGpuFrameCapture {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly backgroundRgb: number;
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

export interface UiCpuOverlayReport {
    readonly overlayCommands: number;
    readonly overlayPixels: number;
    readonly drawnPixels: number;
    readonly strayPixels: number;
}

function stepWith(world: World, claim: UiCommandKindClaim): void {
    const resources = world.resources, claims = resources.getOrCreate(UiCommandKindsDrawnElsewhere), redraw = resources.getOrCreate(FrameRedraw);
    claims.add(claim);
    redraw.request();
    try {
        world.step();
    } finally {
        claims.remove(claim);
        redraw.request();
    }
}

function copiedTexture(texture: UiGpuTextureSource): UiGpuTextureSource {
    return {sizeX: texture.sizeX, sizeY: texture.sizeY, rgba: texture.rgba.slice()};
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
        const texture = batches.textureOf(batch);
        if (texture === undefined) continue;
        const copy = copies.get(texture) ?? copiedTexture(texture);
        copies.set(texture, copy);
        for (let index = batches.firstInstanceOf(batch); index < batches.endOf(batch, instances.count); index++) {
            if (decodeUiGpuInstance(instances.words, index).kind === UI_GPU_IMAGE) textures[index] = copy;
        }
    }
    return textures;
}

export function captureUiGpuFrame(world: World): UiGpuFrameCapture {
    const resources = world.resources;
    stepWith(world, CPU_OVERLAY_PAINTERS_ELSEWHERE);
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
    const {widthPx, heightPx} = capture;
    const built = capture.instances, mask = lookAlikeMaskOf(built, widthPx, heightPx, UI_LOOK_ALIKE_TOLERANCE.edgeBandPx);
    const actual = referenceImageOf(capture, instances);
    const pixels = compareLookAlike(capture.expected, actual, widthPx, heightPx, mask);
    const glyphCells = glyphCellsOf(built.words, built.count, widthPx, heightPx), lineDisagreements = lineDisagreementsOf(built.words, built.count, widthPx, heightPx);
    const ink = compareInk(capture.expected, actual, referenceImageOf(capture, withoutKind(built, UI_GPU_GLYPH)), glyphCells, widthPx, lineDisagreements);
    const wireInk = compareInk(capture.expected, actual, referenceImageOf(capture, withoutKind(built, UI_GPU_LINE)), slantedWireCellsOf(built.words, built.count, widthPx, heightPx), widthPx);
    return {pixels, ink, wireInk, alike: pixels.alike && ink.inkMismatches === 0 && wireInk.inkMismatches === 0};
}

function overlayMaskOf(list: UiDrawList, framebuffer: PixelFramebuffer): {readonly mask: Uint8Array; readonly commands: number} {
    const {widthPx, heightPx} = framebuffer, mask = new Uint8Array(widthPx * heightPx), clip = new SnappedUiRect(), rect = new SnappedUiRect();
    let commands = 0;
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_PAINTER || !staysOnPixelsCpuOverlay(list.painters[command])) continue;
        commands++;
        const unitWidthPx = commandUnitWidthPx(list, command, framebuffer.pixelsPerScreenUnitX), unitHeightPx = unitHeightPxOf(unitWidthPx);
        snapCommandClip(list, command, unitWidthPx, unitHeightPx, widthPx, heightPx, clip);
        const shown = snapCommandRect(list, command, unitWidthPx, unitHeightPx, rect).intersect(clip).clampTo(widthPx, heightPx);
        for (let y = shown.top; y < shown.bottom; y++) mask.fill(OVERLAY, y * widthPx + shown.left, y * widthPx + Math.max(shown.left, shown.right));
    }
    return {mask, commands};
}

export function cpuOverlayReportOf(world: World): UiCpuOverlayReport {
    const builder = uiGpuBuilderForPixelsWorld();
    stepWith(world, {claimedCommandKinds: () => builder.drawnCommandKinds, claimsPainter: painterOrNone => builder.drawsPainter(painterOrNone)});
    const resources = world.resources, framebuffer = resources.get(PixelFramebuffer), pixels = framebuffer.pixels;
    const background = pixelOfRgb(backgroundColorOf(resources.tryGet(PixelRenderSettings))) & PIXEL_RGB_BITS;
    const {mask, commands} = overlayMaskOf(resources.get(UiDrawList), framebuffer);
    let overlayPixels = NO_PIXELS, drawnPixels = NO_PIXELS, strayPixels = NO_PIXELS;
    for (let pixel = 0; pixel < pixels.length; pixel++) {
        const overlay = mask[pixel] === OVERLAY;
        if (overlay) overlayPixels++;
        if ((pixels[pixel] & PIXEL_RGB_BITS) === background) continue;
        drawnPixels++;
        if (!overlay) strayPixels++;
    }
    return {overlayCommands: commands, overlayPixels, drawnPixels, strayPixels};
}
