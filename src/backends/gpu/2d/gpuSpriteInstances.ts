import type {Color} from "../../../engine/rendering/color";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {DepthOrder} from "../../pixels/2d/depthOrder";
import {VEC4_FLOATS} from "../gpuLightPacking";
import type {GpuSpriteAtlasEntry} from "./gpuSpriteAtlas";

export const SPRITE_RECT_OFFSET = 0;
export const SPRITE_ATLAS_OFFSET = SPRITE_RECT_OFFSET + VEC4_FLOATS;
export const SPRITE_COLOR_OFFSET = SPRITE_ATLAS_OFFSET + VEC4_FLOATS;
export const SPRITE_DEPTH_OFFSET = SPRITE_COLOR_OFFSET + VEC4_FLOATS;
export const SPRITE_INSTANCE_FLOATS = SPRITE_DEPTH_OFFSET + 1;
export const RECT_Y = 1, RECT_WIDTH = 2, RECT_HEIGHT = 3;
export const ATLAS_Y = 1, ATLAS_WIDTH = 2, ATLAS_HEIGHT = 3;
export const COLOR_GREEN = 1, COLOR_BLUE = 2, COLOR_OPACITY = 3;
const INITIAL_INSTANCE_CAPACITY = 64;
const GROWTH_FACTOR = 2;
const FULL_FADE = 1;
const NO_FADE = 0;

export function spriteDepthFadeOf(depth: number, maxDepthFade: number): number {
    if (maxDepthFade === Number.POSITIVE_INFINITY) return FULL_FADE;
    const fade = FULL_FADE - depth / maxDepthFade;
    return fade < NO_FADE ? NO_FADE : fade > FULL_FADE ? FULL_FADE : fade;
}

export class GpuSpriteInstances {
    private _floats = new Float32Array(INITIAL_INSTANCE_CAPACITY * SPRITE_INSTANCE_FLOATS);
    private _words = new Uint32Array(this._floats.buffer);
    private _entries: GpuSpriteAtlasEntry[] = [];
    private _spareFloats = new Float32Array(this._floats.length);
    private _spareWords = new Uint32Array(this._spareFloats.buffer);
    private _spareEntries: GpuSpriteAtlasEntry[] = [];
    private readonly _order = new DepthOrder();
    private _count = 0;
    private _isReordered = false;

    public get count(): number {
        return this._count;
    }

    public get capacity(): number {
        return this._floats.length / SPRITE_INSTANCE_FLOATS;
    }

    public get data(): Float32Array {
        return this._floats;
    }

    public entryAt(instance: number): GpuSpriteAtlasEntry {
        return this._entries[instance];
    }

    public begin(): void {
        this._count = 0;
        this._isReordered = false;
    }

    public add(
        entry: GpuSpriteAtlasEntry, xPx: number, yPx: number, widthPx: number, heightPx: number, depth: number, tint: Color, opacity: number, fade: number,
    ): void {
        if (this._count === this.capacity) this.grow();
        const instance = this._count++;
        const base = instance * SPRITE_INSTANCE_FLOATS;
        const floats = this._floats;
        const rect = base + SPRITE_RECT_OFFSET;
        floats[rect] = xPx;
        floats[rect + RECT_Y] = yPx;
        floats[rect + RECT_WIDTH] = widthPx;
        floats[rect + RECT_HEIGHT] = heightPx;
        const color = base + SPRITE_COLOR_OFFSET;
        floats[color] = ((tint >> RED_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX * fade;
        floats[color + COLOR_GREEN] = ((tint >> GREEN_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX * fade;
        floats[color + COLOR_BLUE] = (tint & CHANNEL_MASK) / CHANNEL_MAX * fade;
        floats[color + COLOR_OPACITY] = opacity;
        floats[base + SPRITE_DEPTH_OFFSET] = depth;
        this._entries[instance] = entry;
    }

    public sortBackToFront(): void {
        this._isReordered = true;
        const slots = this.slotsBackToFront();
        const floats = this._floats, words = this._words, entries = this._entries, sortedWords = this._spareWords, sortedEntries = this._spareEntries;
        for (let start = 0, position = 0; start < this._count; start = position) {
            const first = slots[start];
            for (; position < this._count && slots[position] === first + position - start; position++) sortedEntries[position] = entries[slots[position]];
            sortedWords.set(words.subarray(first * SPRITE_INSTANCE_FLOATS, (first + position - start) * SPRITE_INSTANCE_FLOATS), start * SPRITE_INSTANCE_FLOATS);
        }
        this._floats = this._spareFloats;
        this._words = sortedWords;
        this._entries = sortedEntries;
        this._spareFloats = floats;
        this._spareWords = words;
        this._spareEntries = entries;
    }

    public writeAtlasPlacements(): void {
        const words = this._words;
        for (let instance = 0, atlas = SPRITE_ATLAS_OFFSET; instance < this._count; instance++, atlas += SPRITE_INSTANCE_FLOATS) {
            const entry = this._entries[instance];
            words[atlas] = entry.xPx;
            words[atlas + ATLAS_Y] = entry.yPx;
            words[atlas + ATLAS_WIDTH] = entry.widthPx;
            words[atlas + ATLAS_HEIGHT] = entry.heightPx;
        }
    }

    public forgetEntriesPastCount(): void {
        this._entries.length = this._count;
        const spareCount = this._isReordered ? this._count : 0;
        if (this._spareEntries.length > spareCount) this._spareEntries.length = spareCount;
    }

    private slotsBackToFront(): Uint32Array {
        const floats = this._floats, order = this._order, end = this._count * SPRITE_INSTANCE_FLOATS;
        order.begin();
        for (let depth = SPRITE_DEPTH_OFFSET; depth < end; depth += SPRITE_INSTANCE_FLOATS) order.add(floats[depth]);
        return order.slotsBackToFront();
    }

    private grow(): void {
        const floats = new Float32Array(this._floats.length * GROWTH_FACTOR);
        floats.set(this._floats);
        this._floats = floats;
        this._words = new Uint32Array(floats.buffer);
        this._spareFloats = new Float32Array(floats.length);
        this._spareWords = new Uint32Array(this._spareFloats.buffer);
    }
}
