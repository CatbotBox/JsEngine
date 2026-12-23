import {MAT4_FLOATS} from "../../engine/math/mat4Layout";
import {VEC4_FLOATS} from "./gpuLightPacking";
import {GpuRecordPacking} from "./gpuRecordPacking";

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
const INITIAL_SHADOW_MAP_CAPACITY = 1;

export class GpuShadowPacking extends GpuRecordPacking {
    public constructor(initialCapacity: number = INITIAL_SHADOW_MAP_CAPACITY) {
        super(SHADOWS_HEADER_FLOATS, SHADOW_MAP_STRIDE_FLOATS, initialCapacity);
    }

    public override begin(mapCount: number): void {
        super.begin(mapCount);
        this.words[SHADOWS_PRIMARY_LIGHT_OFFSET] = NO_SHADOWED_LIGHT;
        this.words[SHADOWS_MAP_COUNT_OFFSET] = mapCount;
    }

    public setPrimaryLight(lightIndex: number): void {
        this.words[SHADOWS_PRIMARY_LIGHT_OFFSET] = lightIndex;
    }
}
