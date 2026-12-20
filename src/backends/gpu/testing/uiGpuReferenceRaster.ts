import {HALF} from "../../../engine/math/units";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {
    UI_GPU_ATLAS_ORIGIN_WORD,
    UI_GPU_CLIP_LEFT_TOP_WORD,
    UI_GPU_CLIP_RIGHT_BOTTOM_WORD,
    UI_GPU_COLOR_WORD,
    UI_GPU_EDGE_BOTTOM,
    UI_GPU_EDGE_LEFT,
    UI_GPU_EDGE_RIGHT,
    UI_GPU_EDGE_TOP,
    UI_GPU_FILL,
    UI_GPU_GLYPH,
    UI_GPU_IMAGE,
    UI_GPU_INNER_RADIUS_WORD,
    UI_GPU_INSTANCE_WORDS,
    UI_GPU_KIND_AND_EDGES_WORD,
    UI_GPU_KIND_BITS,
    UI_GPU_KIND_MASK,
    UI_GPU_LINE,
    UI_GPU_LINE_END_X_WORD,
    UI_GPU_LINE_END_Y_WORD,
    UI_GPU_LINE_START_X_WORD,
    UI_GPU_LINE_START_Y_WORD,
    UI_GPU_LINE_WIDTH_WORD,
    UI_GPU_OUTER_RADIUS_WORD,
    UI_GPU_RECT_LEFT_TOP_WORD,
    UI_GPU_RECT_RIGHT_BOTTOM_WORD,
    UI_GPU_ROUNDED_FILL,
    UI_GPU_TEXTURE_SIZE_WORD,
    UI_GPU_THICKNESS_WORD,
    UI_GPU_WORLD_VIEW,
} from "../ui/uiGpuInstances";
import {UI_GPU_HALF_PIXEL, UI_GPU_HALF_WORD_BITS, UI_GPU_HALF_WORD_MASK} from "../ui/shaders/uiGpuDrawShader";
import type {UiGpuTextureSource} from "../ui/uiGpuBatches";

const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const ALPHA_BYTE = 3;
const COLOR_GREEN_SHIFT = 8;
const COLOR_BLUE_SHIFT = 16;
const COLOR_ALPHA_SHIFT = 24;
const NO_INSET = 0;
const NO_COVERAGE = 0;
const FULL_COVERAGE = 1;
const NO_ALPHA = 0;
const NO_LENGTH = 0;
const SEGMENT_START = 0;
const SEGMENT_END = 1;
const LAST_TEXEL = 1;
const NO_TEXEL = 0;
const TRANSPARENT: UiGpuColor = {r: 0, g: 0, b: 0, a: NO_ALPHA};

export interface UiGpuEdges {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

export interface UiGpuPoint {
    readonly x: number;
    readonly y: number;
}

export interface UiGpuLineEnds {
    readonly startX: number;
    readonly startY: number;
    readonly endX: number;
    readonly endY: number;
}

export interface UiGpuAtlasTexels {
    readonly sidePx: number;
    readonly texels: Uint8Array;
}

export interface UiGpuColor {
    readonly r: number;
    readonly g: number;
    readonly b: number;
    readonly a: number;
}

export interface DecodedUiGpuInstance {
    readonly kind: number;
    readonly edges: number;
    readonly rect: UiGpuEdges;
    readonly clip: UiGpuEdges;
    readonly color: UiGpuColor;
    readonly thicknessPx: number;
    readonly outerRadiusPx: number;
    readonly innerRadiusPx: number;
    readonly atlasOrigin: UiGpuPoint;
    readonly textureSize: UiGpuPoint;
    readonly lineEnds: UiGpuLineEnds;
    readonly lineWidthPx: number;
}

export interface UiGpuInstanceWords {
    readonly words: Uint32Array;
    readonly count: number;
    readonly textures: readonly (UiGpuTextureSource | undefined)[];
}

export function lowHalf(word: number): number {
    return (word << UI_GPU_HALF_WORD_BITS) >> UI_GPU_HALF_WORD_BITS;
}

export function highHalf(word: number): number {
    return word >> UI_GPU_HALF_WORD_BITS;
}

function edgesOf(leftTop: number, rightBottom: number): UiGpuEdges {
    return {left: lowHalf(leftTop), top: highHalf(leftTop), right: lowHalf(rightBottom), bottom: highHalf(rightBottom)};
}

function unpackColor(word: number): UiGpuColor {
    return {
        r: (word & CHANNEL_MASK) / CHANNEL_MAX,
        g: ((word >>> COLOR_GREEN_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX,
        b: ((word >>> COLOR_BLUE_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX,
        a: ((word >>> COLOR_ALPHA_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX,
    };
}

export function decodeUiGpuInstance(words: Uint32Array, index: number): DecodedUiGpuInstance {
    const base = index * UI_GPU_INSTANCE_WORDS;
    const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
    const kindAndEdges = words[base + UI_GPU_KIND_AND_EDGES_WORD];
    return {
        kind: kindAndEdges & UI_GPU_KIND_MASK,
        edges: kindAndEdges >>> UI_GPU_KIND_BITS,
        rect: edgesOf(words[base + UI_GPU_RECT_LEFT_TOP_WORD], words[base + UI_GPU_RECT_RIGHT_BOTTOM_WORD]),
        clip: edgesOf(words[base + UI_GPU_CLIP_LEFT_TOP_WORD], words[base + UI_GPU_CLIP_RIGHT_BOTTOM_WORD]),
        color: unpackColor(words[base + UI_GPU_COLOR_WORD]),
        thicknessPx: words[base + UI_GPU_THICKNESS_WORD],
        outerRadiusPx: floats[base + UI_GPU_OUTER_RADIUS_WORD],
        innerRadiusPx: floats[base + UI_GPU_INNER_RADIUS_WORD],
        atlasOrigin: {x: lowHalf(words[base + UI_GPU_ATLAS_ORIGIN_WORD]), y: highHalf(words[base + UI_GPU_ATLAS_ORIGIN_WORD])},
        textureSize: {x: words[base + UI_GPU_TEXTURE_SIZE_WORD] & UI_GPU_HALF_WORD_MASK, y: words[base + UI_GPU_TEXTURE_SIZE_WORD] >>> UI_GPU_HALF_WORD_BITS},
        lineEnds: {
            startX: floats[base + UI_GPU_LINE_START_X_WORD], startY: floats[base + UI_GPU_LINE_START_Y_WORD],
            endX: floats[base + UI_GPU_LINE_END_X_WORD], endY: floats[base + UI_GPU_LINE_END_Y_WORD],
        },
        lineWidthPx: floats[base + UI_GPU_LINE_WIDTH_WORD],
    };
}

export function shownCellOf(instance: DecodedUiGpuInstance, widthPx: number, heightPx: number): UiGpuEdges {
    const {rect, clip} = instance;
    return {
        left: Math.max(0, rect.left, clip.left), top: Math.max(0, rect.top, clip.top),
        right: Math.min(widthPx, rect.right, clip.right), bottom: Math.min(heightPx, rect.bottom, clip.bottom),
    };
}

export function decodedRgbOf(color: UiGpuColor): number {
    return (Math.round(color.r * CHANNEL_MAX) << RED_SHIFT) | (Math.round(color.g * CHANNEL_MAX) << GREEN_SHIFT) | Math.round(color.b * CHANNEL_MAX);
}

export function roundedRectDistance(x: number, y: number, rect: UiGpuEdges, radiusPx: number): number {
    const centreX = (rect.left + rect.right) * HALF, centreY = (rect.top + rect.bottom) * HALF;
    const qx = Math.abs(x - centreX) - (rect.right - rect.left) * HALF + radiusPx;
    const qy = Math.abs(y - centreY) - (rect.bottom - rect.top) * HALF + radiusPx;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radiusPx;
}

export function coverageOf(distancePx: number): number {
    return Math.min(FULL_COVERAGE, Math.max(NO_COVERAGE, UI_GPU_HALF_PIXEL - distancePx));
}

function insetOf(edges: number, edge: number, thicknessPx: number): number {
    return (edges & edge) !== 0 ? thicknessPx : NO_INSET;
}

export function innerRectOf(rect: UiGpuEdges, thicknessPx: number, edges: number): UiGpuEdges {
    return {
        left: rect.left + insetOf(edges, UI_GPU_EDGE_LEFT, thicknessPx),
        top: rect.top + insetOf(edges, UI_GPU_EDGE_TOP, thicknessPx),
        right: rect.right - insetOf(edges, UI_GPU_EDGE_RIGHT, thicknessPx),
        bottom: rect.bottom - insetOf(edges, UI_GPU_EDGE_BOTTOM, thicknessPx),
    };
}

export function shapeCoverage(instance: DecodedUiGpuInstance, x: number, y: number): number {
    if (instance.kind === UI_GPU_FILL) return FULL_COVERAGE;
    const outer = coverageOf(roundedRectDistance(x, y, instance.rect, instance.outerRadiusPx));
    if (instance.kind === UI_GPU_ROUNDED_FILL) return outer;
    const inner = innerRectOf(instance.rect, instance.thicknessPx, instance.edges);
    if (inner.left >= inner.right || inner.top >= inner.bottom) return outer;
    return outer * (FULL_COVERAGE - coverageOf(roundedRectDistance(x, y, inner, instance.innerRadiusPx)));
}

export function segmentDistance(x: number, y: number, ends: UiGpuLineEnds): number {
    const alongX = ends.endX - ends.startX, alongY = ends.endY - ends.startY;
    const offsetX = x - ends.startX, offsetY = y - ends.startY;
    const lengthSquared = alongX * alongX + alongY * alongY;
    const reach = lengthSquared > NO_LENGTH ? Math.min(SEGMENT_END, Math.max(SEGMENT_START, (offsetX * alongX + offsetY * alongY) / lengthSquared)) : SEGMENT_START;
    return Math.hypot(offsetX - alongX * reach, offsetY - alongY * reach);
}

export function capsuleCoverage(x: number, y: number, ends: UiGpuLineEnds, widthPx: number): number {
    return coverageOf(segmentDistance(x, y, ends) - widthPx * HALF);
}

export function glyphTexel(x: number, y: number, rect: UiGpuEdges, atlasOrigin: UiGpuPoint): UiGpuPoint {
    return {x: Math.floor(x - rect.left) + atlasOrigin.x, y: Math.floor(y - rect.top) + atlasOrigin.y};
}

export function coverageAt(instance: DecodedUiGpuInstance, x: number, y: number, atlas: UiGpuAtlasTexels): number {
    if (instance.kind === UI_GPU_GLYPH) {
        const texel = glyphTexel(x, y, instance.rect, instance.atlasOrigin);
        return atlas.texels[texel.y * atlas.sidePx + texel.x] / CHANNEL_MAX;
    }
    if (instance.kind === UI_GPU_LINE) return capsuleCoverage(x, y, instance.lineEnds, instance.lineWidthPx);
    return shapeCoverage(instance, x, y);
}

export function imageTexel(x: number, y: number, rect: UiGpuEdges, textureSize: UiGpuPoint): UiGpuPoint {
    return {
        x: Math.floor(Math.floor(x - rect.left) * textureSize.x / (rect.right - rect.left)),
        y: Math.floor(Math.floor(y - rect.top) * textureSize.y / (rect.bottom - rect.top)),
    };
}

export function worldViewTexel(x: number, y: number, rect: UiGpuEdges, textureSize: UiGpuPoint): UiGpuPoint {
    return {
        x: Math.min(textureSize.x - LAST_TEXEL, Math.floor(Math.max(NO_TEXEL, (x - rect.left) * textureSize.x / (rect.right - rect.left)))),
        y: Math.min(textureSize.y - LAST_TEXEL, Math.floor(Math.max(NO_TEXEL, (y - rect.top) * textureSize.y / (rect.bottom - rect.top)))),
    };
}

export function tintedTexel(texel: UiGpuColor, tint: UiGpuColor): UiGpuColor {
    return {
        r: Math.round(texel.r * tint.r * CHANNEL_MAX) / CHANNEL_MAX,
        g: Math.round(texel.g * tint.g * CHANNEL_MAX) / CHANNEL_MAX,
        b: Math.round(texel.b * tint.b * CHANNEL_MAX) / CHANNEL_MAX,
        a: texel.a * tint.a,
    };
}

function texelOf(texture: UiGpuTextureSource, texel: UiGpuPoint): UiGpuColor {
    const index = (texel.y * texture.sizeX + texel.x) * RGBA_BYTES_PER_PIXEL, rgba = texture.rgba;
    return {r: rgba[index] / CHANNEL_MAX, g: rgba[index + GREEN_BYTE] / CHANNEL_MAX, b: rgba[index + BLUE_BYTE] / CHANNEL_MAX, a: rgba[index + ALPHA_BYTE] / CHANNEL_MAX};
}

export function colorAt(instance: DecodedUiGpuInstance, x: number, y: number, atlas: UiGpuAtlasTexels, textureOrNone: UiGpuTextureSource | undefined): UiGpuColor {
    if (instance.kind === UI_GPU_IMAGE) {
        if (textureOrNone === undefined) return TRANSPARENT;
        return tintedTexel(texelOf(textureOrNone, imageTexel(x, y, instance.rect, instance.textureSize)), instance.color);
    }
    if (instance.kind === UI_GPU_WORLD_VIEW) {
        if (textureOrNone === undefined) return TRANSPARENT;
        return {...texelOf(textureOrNone, worldViewTexel(x, y, instance.rect, instance.textureSize)), a: FULL_COVERAGE};
    }
    return {...instance.color, a: instance.color.a * coverageAt(instance, x, y, atlas)};
}

function blendChannel(target: Uint8Array | Uint8ClampedArray, index: number, source: number, alpha: number): void {
    target[index] = Math.round((source * alpha + target[index] / CHANNEL_MAX * (FULL_COVERAGE - alpha)) * CHANNEL_MAX);
}

function blendPixel(target: Uint8Array | Uint8ClampedArray, index: number, color: UiGpuColor): void {
    const alpha = color.a;
    blendChannel(target, index, color.r, alpha);
    blendChannel(target, index + GREEN_BYTE, color.g, alpha);
    blendChannel(target, index + BLUE_BYTE, color.b, alpha);
    target[index + ALPHA_BYTE] = Math.round((alpha + target[index + ALPHA_BYTE] / CHANNEL_MAX * (FULL_COVERAGE - alpha)) * CHANNEL_MAX);
}

export function rasterizeUiGpuInstances(instances: UiGpuInstanceWords, atlas: UiGpuAtlasTexels, target: Uint8Array | Uint8ClampedArray, widthPx: number, heightPx: number): void {
    for (let index = 0; index < instances.count; index++) {
        const instance = decodeUiGpuInstance(instances.words, index), rect = instance.rect, clip = instance.clip, texture = instances.textures[index];
        const left = Math.max(0, rect.left, clip.left), top = Math.max(0, rect.top, clip.top);
        const right = Math.min(widthPx, rect.right, clip.right), bottom = Math.min(heightPx, rect.bottom, clip.bottom);
        for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) {
                const color = colorAt(instance, x + HALF, y + HALF, atlas, texture);
                if (color.a > NO_ALPHA) blendPixel(target, (y * widthPx + x) * RGBA_BYTES_PER_PIXEL, color);
            }
        }
    }
}
