import {MAT4_FLOATS} from "../../engine/math/mat4Layout";
import {VEC4_FLOATS} from "./gpuLightPacking";

export const SHADOWS_PRIMARY_LIGHT_OFFSET = 0;
export const SHADOWS_MAP_COUNT_OFFSET = SHADOWS_PRIMARY_LIGHT_OFFSET + 1;
export const SHADOWS_HEADER_FLOATS = VEC4_FLOATS;

export const SHADOW_MAP_VIEW_TO_LIGHT_OFFSET = 0;
export const SHADOW_MAP_PROJECTION_OFFSET = SHADOW_MAP_VIEW_TO_LIGHT_OFFSET + MAT4_FLOATS;
export const SHADOW_MAP_LAYER_OFFSET = SHADOW_MAP_PROJECTION_OFFSET + 1;
export const SHADOW_MAP_DEPTH_BIAS_OFFSET = SHADOW_MAP_LAYER_OFFSET + 1;
export const SHADOW_MAP_NORMAL_OFFSET_OFFSET = SHADOW_MAP_DEPTH_BIAS_OFFSET + 1;
export const SHADOW_MAP_FILTER_STEP_OFFSET = SHADOW_MAP_NORMAL_OFFSET_OFFSET + 1;
export const SHADOW_MAP_STRENGTH_OFFSET = SHADOW_MAP_FILTER_STEP_OFFSET + 1;
export const SHADOW_MAP_FADE_START_OFFSET = SHADOW_MAP_STRENGTH_OFFSET + 1;
export const SHADOW_MAP_FADE_INVERSE_LENGTH_OFFSET = SHADOW_MAP_FADE_START_OFFSET + 1;
export const SHADOW_MAP_DEPTH_SCALE_OFFSET = SHADOW_MAP_FADE_INVERSE_LENGTH_OFFSET + 1;
export const SHADOW_MAP_DEPTH_OFFSET_OFFSET = SHADOW_MAP_DEPTH_SCALE_OFFSET + 1;
const SHADOW_MAP_RESERVED_FLOATS = 2;
export const SHADOW_MAP_STRIDE_FLOATS = SHADOW_MAP_DEPTH_OFFSET_OFFSET + 1 + SHADOW_MAP_RESERVED_FLOATS;

export const SHADOW_PROJECTION_ORTHOGRAPHIC = 0;
export const SHADOW_PROJECTION_PERSPECTIVE = 1;
export const SHADOW_PROJECTION_CUBE = 2;

export const NO_SHADOWED_LIGHT = 0xFFFFFFFF;
export const MIN_SHADOW_FADE_LENGTH = 1e-3;
export const SHADOW_MAP_FARTHEST_DEPTH = 1;
export const FULLY_LIT = 1;
export const MAX_DISTANCE_BIAS_FRACTION = 0.5;
const MIN_PACKED_SHADOW_MAPS = 1;
const GROWTH_FACTOR = 2;

function floatsFor(mapCapacity: number): number {
    return SHADOWS_HEADER_FLOATS + Math.max(MIN_PACKED_SHADOW_MAPS, mapCapacity) * SHADOW_MAP_STRIDE_FLOATS;
}

export class GpuShadowPacking {
    private _data: Float32Array;
    private _words: Uint32Array;
    private _count = 0;

    public constructor(initialCapacity: number = MIN_PACKED_SHADOW_MAPS) {
        this._data = new Float32Array(floatsFor(initialCapacity));
        this._words = new Uint32Array(this._data.buffer);
    }

    public get data(): Float32Array {
        return this._data;
    }

    public get words(): Uint32Array {
        return this._words;
    }

    public get capacity(): number {
        return (this._data.length - SHADOWS_HEADER_FLOATS) / SHADOW_MAP_STRIDE_FLOATS;
    }

    public get count(): number {
        return this._count;
    }

    public get usedFloats(): number {
        return floatsFor(this._count);
    }

    public begin(mapCount: number): void {
        if (mapCount > this.capacity) {
            let capacity = this.capacity;
            while (capacity < mapCount) capacity *= GROWTH_FACTOR;
            this._data = new Float32Array(floatsFor(capacity));
            this._words = new Uint32Array(this._data.buffer);
        }
        this._count = mapCount;
        this._data.fill(0, 0, this.usedFloats);
        this._words[SHADOWS_PRIMARY_LIGHT_OFFSET] = NO_SHADOWED_LIGHT;
        this._words[SHADOWS_MAP_COUNT_OFFSET] = mapCount;
    }

    public setPrimaryLight(lightIndex: number): void {
        this._words[SHADOWS_PRIMARY_LIGHT_OFFSET] = lightIndex;
    }
}
