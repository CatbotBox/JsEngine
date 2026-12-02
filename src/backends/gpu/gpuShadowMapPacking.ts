import type {GpuShadowFit} from "./gpuShadowFit";
import type {GpuShadowFrustum} from "./gpuShadowFrustum";
import type {GpuShadowCube} from "./gpuShadowCube";
import {
    MAX_DISTANCE_BIAS_FRACTION,
    MIN_SHADOW_FADE_LENGTH,
    SHADOW_MAP_DEPTH_BIAS_OFFSET,
    SHADOW_MAP_DEPTH_OFFSET_OFFSET,
    SHADOW_MAP_DEPTH_SCALE_OFFSET,
    SHADOW_MAP_FADE_INVERSE_LENGTH_OFFSET,
    SHADOW_MAP_FADE_START_OFFSET,
    SHADOW_MAP_FILTER_STEP_OFFSET,
    SHADOW_MAP_LAYER_OFFSET,
    SHADOW_MAP_NORMAL_OFFSET_OFFSET,
    SHADOW_MAP_PROJECTION_OFFSET,
    SHADOW_MAP_STRENGTH_OFFSET,
    SHADOW_MAP_STRIDE_FLOATS,
    SHADOW_MAP_VIEW_TO_LIGHT_OFFSET,
    SHADOW_PROJECTION_CUBE,
    SHADOW_PROJECTION_ORTHOGRAPHIC,
    SHADOW_PROJECTION_PERSPECTIVE,
    SHADOWS_HEADER_FLOATS,
} from "./gpuShadowPacking";
import type {GpuShadowPacking} from "./gpuShadowPacking";
import {nonNegativeOrZero, unitIntervalOf} from "./gpuShadowSettings";
import type {GpuShadowSettings} from "./gpuShadowSettings";

const NO_FADE_START = 0;
const NO_FADE = 0;
const NO_DEPTH_SCALE = 0;
const NO_DEPTH_OFFSET = 0;

function mapOffset(map: number): number {
    return SHADOWS_HEADER_FLOATS + map * SHADOW_MAP_STRIDE_FLOATS;
}

export function packShadowsOff(out: GpuShadowPacking): void {
    out.begin(0);
}

function packCommon(out: GpuShadowPacking, map: number, viewToLight: Float32Array, projection: number, layer: number, settings: GpuShadowSettings, filterStep: number): number {
    const o = mapOffset(map);
    out.data.set(viewToLight, o + SHADOW_MAP_VIEW_TO_LIGHT_OFFSET);
    out.words[o + SHADOW_MAP_PROJECTION_OFFSET] = projection;
    out.words[o + SHADOW_MAP_LAYER_OFFSET] = layer;
    out.data[o + SHADOW_MAP_FILTER_STEP_OFFSET] = filterStep;
    out.data[o + SHADOW_MAP_STRENGTH_OFFSET] = unitIntervalOf(settings.strength);
    return o;
}

function packDistanceScaled(out: GpuShadowPacking, o: number, settings: GpuShadowSettings, texelSpread: number, viewUnitsPerWorldUnit: number,
    depthScale: number, depthOffset: number): void {
    const data = out.data;
    data[o + SHADOW_MAP_DEPTH_BIAS_OFFSET] = Math.min(nonNegativeOrZero(settings.depthBiasTexels) * texelSpread, MAX_DISTANCE_BIAS_FRACTION);
    data[o + SHADOW_MAP_NORMAL_OFFSET_OFFSET] = nonNegativeOrZero(settings.normalBiasTexels) * texelSpread * viewUnitsPerWorldUnit;
    data[o + SHADOW_MAP_FADE_START_OFFSET] = NO_FADE_START;
    data[o + SHADOW_MAP_FADE_INVERSE_LENGTH_OFFSET] = NO_FADE;
    data[o + SHADOW_MAP_DEPTH_SCALE_OFFSET] = depthScale;
    data[o + SHADOW_MAP_DEPTH_OFFSET_OFFSET] = depthOffset;
}

export function packDirectionalShadowMap(out: GpuShadowPacking, map: number, fit: GpuShadowFit, settings: GpuShadowSettings, layer: number): void {
    const o = packCommon(out, map, fit.viewToLightClip, SHADOW_PROJECTION_ORTHOGRAPHIC, layer, settings, nonNegativeOrZero(settings.filterRadiusTexels) / fit.mapSize);
    const data = out.data;
    data[o + SHADOW_MAP_DEPTH_BIAS_OFFSET] = nonNegativeOrZero(settings.depthBiasTexels) * fit.texelWorldSize / fit.depthRange;
    data[o + SHADOW_MAP_NORMAL_OFFSET_OFFSET] = nonNegativeOrZero(settings.normalBiasTexels) * fit.texelWorldSize * fit.viewUnitsPerWorldUnit;
    const fadeLength = Math.max(MIN_SHADOW_FADE_LENGTH, fit.sliceFarViewDepth * unitIntervalOf(settings.fadeFraction));
    data[o + SHADOW_MAP_FADE_START_OFFSET] = fit.sliceFarViewDepth - fadeLength;
    data[o + SHADOW_MAP_FADE_INVERSE_LENGTH_OFFSET] = 1 / fadeLength;
    data[o + SHADOW_MAP_DEPTH_SCALE_OFFSET] = NO_DEPTH_SCALE;
    data[o + SHADOW_MAP_DEPTH_OFFSET_OFFSET] = NO_DEPTH_OFFSET;
}

export function packPerspectiveShadowMap(out: GpuShadowPacking, map: number, frustum: GpuShadowFrustum, settings: GpuShadowSettings, layer: number,
    viewUnitsPerWorldUnit: number): void {
    const o = packCommon(out, map, frustum.viewToLightClip, SHADOW_PROJECTION_PERSPECTIVE, layer, settings, nonNegativeOrZero(settings.filterRadiusTexels) / frustum.mapSize);
    packDistanceScaled(out, o, settings, frustum.texelSpread, viewUnitsPerWorldUnit, frustum.depthScale, frustum.depthOffset);
}

export function packCubeShadowMap(out: GpuShadowPacking, map: number, cube: GpuShadowCube, settings: GpuShadowSettings, layer: number,
    viewUnitsPerWorldUnit: number): void {
    const texelSpread = cube.texelSpread;
    const o = packCommon(out, map, cube.viewToLightOffset, SHADOW_PROJECTION_CUBE, layer, settings, nonNegativeOrZero(settings.filterRadiusTexels) * texelSpread);
    packDistanceScaled(out, o, settings, texelSpread, viewUnitsPerWorldUnit, cube.depthScale, cube.depthOffset);
}
