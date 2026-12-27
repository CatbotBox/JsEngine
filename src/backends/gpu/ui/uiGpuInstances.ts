import {Color} from "../../../engine/rendering/color";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import type {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";

export const UI_GPU_FILL = 0;
export const UI_GPU_ROUNDED_FILL = 1;
export const UI_GPU_OUTLINE = 2;
export const UI_GPU_GLYPH = 3;
export const UI_GPU_IMAGE = 4;
export const UI_GPU_LINE = 5;
export const UI_GPU_WORLD_VIEW = 6;

export const UI_GPU_KIND_BITS = 8;
export const UI_GPU_KIND_MASK = (1 << UI_GPU_KIND_BITS) - 1;
export const UI_GPU_EDGE_LEFT = 1;
export const UI_GPU_EDGE_TOP = 2;
export const UI_GPU_EDGE_RIGHT = 4;
export const UI_GPU_EDGE_BOTTOM = 8;
export const UI_GPU_NO_EDGES = 0;
export const UI_GPU_ALL_EDGES = UI_GPU_EDGE_LEFT | UI_GPU_EDGE_TOP | UI_GPU_EDGE_RIGHT | UI_GPU_EDGE_BOTTOM;

export const UI_GPU_RECT_LEFT_TOP_WORD = 0;
export const UI_GPU_RECT_RIGHT_BOTTOM_WORD = 1;
export const UI_GPU_CLIP_LEFT_TOP_WORD = 2;
export const UI_GPU_CLIP_RIGHT_BOTTOM_WORD = 3;
export const UI_GPU_COLOR_WORD = 4;
export const UI_GPU_KIND_AND_EDGES_WORD = 5;
export const UI_GPU_THICKNESS_WORD = 6;
export const UI_GPU_OUTER_RADIUS_WORD = 7;
export const UI_GPU_INNER_RADIUS_WORD = 8;
export const UI_GPU_ATLAS_ORIGIN_WORD = 9;
export const UI_GPU_TEXTURE_SIZE_WORD = 10;
export const UI_GPU_LINE_WIDTH_WORD = 11;
export const UI_GPU_LINE_START_X_WORD = UI_GPU_OUTER_RADIUS_WORD;
export const UI_GPU_LINE_START_Y_WORD = UI_GPU_INNER_RADIUS_WORD;
export const UI_GPU_LINE_END_X_WORD = UI_GPU_ATLAS_ORIGIN_WORD;
export const UI_GPU_LINE_END_Y_WORD = UI_GPU_TEXTURE_SIZE_WORD;
export const UI_GPU_WORD_BYTES = 4;
export const UI_GPU_INSTANCE_WORDS = 12;
export const UI_GPU_INSTANCE_BYTES = UI_GPU_INSTANCE_WORDS * UI_GPU_WORD_BYTES;
export const UI_GPU_NO_ALPHA = 0;

const HALF_WORD_BITS = 16;
const HALVES_PER_WORD = 2;
const HIGH_HALF = 1;
const SMALLEST_EDGE_PX = -32768;
const LARGEST_EDGE_PX = 32767;
const COLOR_GREEN_SHIFT = 8;
const COLOR_BLUE_SHIFT = 16;
const COLOR_ALPHA_SHIFT = 24;
const INITIAL_CAPACITY_INSTANCES = 256;
const GROWTH_FACTOR = 2;
const NO_THICKNESS_PX = 0;
const NO_RADIUS_PX = 0;
const NO_WORD = 0;
const NO_ATLAS_ORIGIN = 0;
const NO_TEXTURE_SIZE = 0;
const NO_OPACITY = 0;
const FULL_OPACITY = 1;

export function uiGpuColorOf(rgb: Color, alpha: number): number {
    return ((rgb >> RED_SHIFT) & CHANNEL_MASK)
        | (((rgb >> GREEN_SHIFT) & CHANNEL_MASK) << COLOR_GREEN_SHIFT)
        | ((rgb & CHANNEL_MASK) << COLOR_BLUE_SHIFT)
        | ((alpha & CHANNEL_MASK) << COLOR_ALPHA_SHIFT);
}

export function uiGpuAlphaOf(opacity: number): number {
    return Math.round(Math.min(FULL_OPACITY, Math.max(NO_OPACITY, opacity)) * CHANNEL_MAX) || UI_GPU_NO_ALPHA;
}

export function uiGpuAtlasOriginOf(leftPx: number, topPx: number): number {
    return leftPx | (topPx << HALF_WORD_BITS);
}

export function uiGpuTextureSizeOf(widthPx: number, heightPx: number): number {
    return widthPx | (heightPx << HALF_WORD_BITS);
}

export function uiGpuKindAndEdgesOf(kind: number, edges: number): number {
    return kind | (edges << UI_GPU_KIND_BITS);
}

function edgePx(value: number): number {
    return Math.max(SMALLEST_EDGE_PX, Math.min(LARGEST_EDGE_PX, value));
}

export type UiGpuDrawnInstances = Pick<UiGpuInstances, "words" | "count" | "capacity">;

export class UiGpuInstances {
    private _count = 0;
    private _words = new Uint32Array(INITIAL_CAPACITY_INSTANCES * UI_GPU_INSTANCE_WORDS);
    private _halves = new Int16Array(this._words.buffer);
    private _floats = new Float32Array(this._words.buffer);

    public get count(): number {
        return this._count;
    }

    public get capacity(): number {
        return this._words.length / UI_GPU_INSTANCE_WORDS;
    }

    public get words(): Uint32Array {
        return this._words;
    }

    public clear(): void {
        this._count = 0;
    }

    public pushFill(kind: number, left: number, top: number, right: number, bottom: number, clip: SnappedUiRect, color: number, radiusPx: number): void {
        this.push(uiGpuKindAndEdgesOf(kind, UI_GPU_NO_EDGES), left, top, right, bottom, clip, color, NO_THICKNESS_PX, radiusPx, NO_RADIUS_PX, NO_ATLAS_ORIGIN, NO_TEXTURE_SIZE);
    }

    public pushOutline(edges: number, left: number, top: number, right: number, bottom: number, clip: SnappedUiRect, color: number, thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number): void {
        this.push(uiGpuKindAndEdgesOf(UI_GPU_OUTLINE, edges), left, top, right, bottom, clip, color, thicknessPx, outerRadiusPx, innerRadiusPx, NO_ATLAS_ORIGIN, NO_TEXTURE_SIZE);
    }

    public pushGlyph(left: number, top: number, right: number, bottom: number, clip: SnappedUiRect, color: number, atlasOrigin: number): void {
        this.push(uiGpuKindAndEdgesOf(UI_GPU_GLYPH, UI_GPU_NO_EDGES), left, top, right, bottom, clip, color, NO_THICKNESS_PX, NO_RADIUS_PX, NO_RADIUS_PX, atlasOrigin, NO_TEXTURE_SIZE);
    }

    public pushImage(left: number, top: number, right: number, bottom: number, clip: SnappedUiRect, color: number, textureSize: number): void {
        this.push(uiGpuKindAndEdgesOf(UI_GPU_IMAGE, UI_GPU_NO_EDGES), left, top, right, bottom, clip, color, NO_THICKNESS_PX, NO_RADIUS_PX, NO_RADIUS_PX, NO_ATLAS_ORIGIN, textureSize);
    }

    public pushWorldView(left: number, top: number, right: number, bottom: number, clip: SnappedUiRect, textureSize: number): void {
        this.push(uiGpuKindAndEdgesOf(UI_GPU_WORLD_VIEW, UI_GPU_NO_EDGES), left, top, right, bottom, clip, uiGpuColorOf(Color.WHITE, CHANNEL_MAX), NO_THICKNESS_PX, NO_RADIUS_PX, NO_RADIUS_PX, NO_ATLAS_ORIGIN, textureSize);
    }

    public pushLine(
        left: number, top: number, right: number, bottom: number, clip: SnappedUiRect, color: number, brushPx: number, widthPx: number, startX: number, startY: number, endX: number, endY: number,
    ): void {
        const base = this.pushCommonWords(uiGpuKindAndEdgesOf(UI_GPU_LINE, UI_GPU_NO_EDGES), left, top, right, bottom, clip, color, brushPx), floats = this._floats;
        floats[base + UI_GPU_LINE_START_X_WORD] = startX;
        floats[base + UI_GPU_LINE_START_Y_WORD] = startY;
        floats[base + UI_GPU_LINE_END_X_WORD] = endX;
        floats[base + UI_GPU_LINE_END_Y_WORD] = endY;
        floats[base + UI_GPU_LINE_WIDTH_WORD] = widthPx;
    }

    private push(
        kindAndEdges: number, left: number, top: number, right: number, bottom: number, clip: SnappedUiRect, color: number,
        thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number, atlasOrigin: number, textureSize: number,
    ): void {
        const base = this.pushCommonWords(kindAndEdges, left, top, right, bottom, clip, color, thicknessPx), words = this._words;
        this._floats[base + UI_GPU_OUTER_RADIUS_WORD] = outerRadiusPx;
        this._floats[base + UI_GPU_INNER_RADIUS_WORD] = innerRadiusPx;
        words[base + UI_GPU_ATLAS_ORIGIN_WORD] = atlasOrigin;
        words[base + UI_GPU_TEXTURE_SIZE_WORD] = textureSize;
        words[base + UI_GPU_LINE_WIDTH_WORD] = NO_WORD;
    }

    private pushCommonWords(kindAndEdges: number, left: number, top: number, right: number, bottom: number, clip: SnappedUiRect, color: number, thicknessPx: number): number {
        const base = this._count * UI_GPU_INSTANCE_WORDS;
        if (base === this._words.length) this.grow();
        const words = this._words;
        this.setHalves(base + UI_GPU_RECT_LEFT_TOP_WORD, left, top);
        this.setHalves(base + UI_GPU_RECT_RIGHT_BOTTOM_WORD, right, bottom);
        this.setHalves(base + UI_GPU_CLIP_LEFT_TOP_WORD, clip.left, clip.top);
        this.setHalves(base + UI_GPU_CLIP_RIGHT_BOTTOM_WORD, clip.right, clip.bottom);
        words[base + UI_GPU_COLOR_WORD] = color;
        words[base + UI_GPU_KIND_AND_EDGES_WORD] = kindAndEdges;
        words[base + UI_GPU_THICKNESS_WORD] = thicknessPx;
        this._count++;
        return base;
    }

    private setHalves(word: number, low: number, high: number): void {
        const half = word * HALVES_PER_WORD;
        this._halves[half] = edgePx(low);
        this._halves[half + HIGH_HALF] = edgePx(high);
    }

    private grow(): void {
        const words = new Uint32Array(this._words.length * GROWTH_FACTOR);
        words.set(this._words);
        this._words = words;
        this._halves = new Int16Array(words.buffer);
        this._floats = new Float32Array(words.buffer);
    }
}
