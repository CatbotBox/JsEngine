import {AGX_TONE_MAPPING, REINHARD_TONE_MAPPING} from "../gpuPostProcessSettings";
import type {GpuToneMapping} from "../gpuPostProcessSettings";
import {COLOR_SPACE_WGSL} from "./colorSpaceShader";
import {POST_PROCESS_WGSL_TEMPLATE} from "./postProcess.wgsl.generated";
import {POST_BLOOM_BINDING, POST_PROCESS_BIND_GROUP, POST_SAMPLER_BINDING, POST_SOURCE_BINDING, POST_UNIFORMS_BINDING} from "./postProcessLayout";
import {fillWgslPlaceholders, wgslFloat} from "./wgsl";

export const POST_PROCESS_SHADER_NAME = "post process";
export const FULL_SCREEN_VERTEX_ENTRY_POINT = "fullScreenVertexMain";
export const BLOOM_DOWNSAMPLE_ENTRY_POINT = "bloomDownsampleMain";
export const BLOOM_UPSAMPLE_ENTRY_POINT = "bloomUpsampleMain";
export const COMPOSITE_ENTRY_POINT = "compositeMain";

export const POST_EXPOSURE_OFFSET = 0;
export const POST_BLOOM_INTENSITY_OFFSET = POST_EXPOSURE_OFFSET + 1;
export const POST_BLOOM_THRESHOLD_OFFSET = POST_BLOOM_INTENSITY_OFFSET + 1;
export const POST_BLOOM_KNEE_OFFSET = POST_BLOOM_THRESHOLD_OFFSET + 1;
export const POST_PROCESS_UNIFORM_FLOATS = POST_BLOOM_KNEE_OFFSET + 1;

export const BLOOM_PREFILTER_OVERRIDE = "BLOOM_PREFILTER";
export const TONE_MAPPING_OVERRIDE = "TONE_MAPPING";
export const ENCODE_SRGB_OUTPUT_OVERRIDE = "ENCODE_SRGB_OUTPUT";

export const ACES_TONE_MAPPING_ID = 0;
export const AGX_TONE_MAPPING_ID = 1;
export const REINHARD_TONE_MAPPING_ID = 2;

export const ACES_A = 2.51;
export const ACES_B = 0.03;
export const ACES_C = 2.43;
export const ACES_D = 0.59;
export const ACES_E = 0.14;

export const AGX_MIN_EV = -12.47393;
export const AGX_MAX_EV = 4.026069;
export const AGX_SMALLEST_INPUT = 1e-10;
export const AGX_DISPLAY_GAMMA = 2.2;
export const AGX_INSET_COLUMNS: readonly number[] = [
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104,
];
export const AGX_OUTSET_COLUMNS: readonly number[] = [
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116,
];
export const AGX_CURVE_COEFFICIENTS: readonly number[] = [-0.00232, 0.1191, 0.4298, -6.868, 31.96, -40.14, 15.5];

export const LUMA_WEIGHTS: readonly number[] = [0.2126, 0.7152, 0.0722];
export const DOWNSAMPLE_OUTER_REACH_TEXELS = 2;
export const DOWNSAMPLE_INNER_REACH_TEXELS = 1;
export const DOWNSAMPLE_CENTRE_WEIGHT = 0.5;
export const DOWNSAMPLE_CORNER_WEIGHT = 0.125;
export const BOX_AVERAGE = 0.25;
export const TENT_REACH_TEXELS = 1;
export const TENT_CENTRE_WEIGHT = 4;
export const TENT_EDGE_WEIGHT = 2;
export const TENT_CORNER_WEIGHT = 1;
export const TENT_TOTAL_WEIGHT = TENT_CENTRE_WEIGHT + TENT_EDGE_WEIGHT * 4 + TENT_CORNER_WEIGHT * 4;
export const SMALLEST_BLOOM_BRIGHTNESS = 1e-4;
export const SOURCE_MIP_LEVEL = 0;
const KNEE_HALF = 0.5;
const KNEE_DOUBLE = 2;

export function toneMappingIdOf(toneMapping: GpuToneMapping): number {
    switch (toneMapping) {
        case AGX_TONE_MAPPING:
            return AGX_TONE_MAPPING_ID;
        case REINHARD_TONE_MAPPING:
            return REINHARD_TONE_MAPPING_ID;
        default:
            return ACES_TONE_MAPPING_ID;
    }
}

function wgslFloats(values: readonly number[]): string {
    return values.map(wgslFloat).join(", ");
}

function agxCurveValues(): Record<string, string> {
    return Object.fromEntries(AGX_CURVE_COEFFICIENTS.map((coefficient, power) => [`AGX_CURVE_${power}`, wgslFloat(coefficient)]));
}

export const POST_PROCESS_WGSL = fillWgslPlaceholders(POST_PROCESS_WGSL_TEMPLATE, {
    ACES_A: wgslFloat(ACES_A),
    ACES_B: wgslFloat(ACES_B),
    ACES_C: wgslFloat(ACES_C),
    ACES_D: wgslFloat(ACES_D),
    ACES_E: wgslFloat(ACES_E),
    AGX_MIN_EV: wgslFloat(AGX_MIN_EV),
    AGX_MAX_EV: wgslFloat(AGX_MAX_EV),
    AGX_SMALLEST_INPUT: wgslFloat(AGX_SMALLEST_INPUT),
    AGX_DISPLAY_GAMMA: wgslFloat(AGX_DISPLAY_GAMMA),
    AGX_INSET_COLUMNS: wgslFloats(AGX_INSET_COLUMNS),
    AGX_OUTSET_COLUMNS: wgslFloats(AGX_OUTSET_COLUMNS),
    ...agxCurveValues(),
    LUMA_WEIGHTS: wgslFloats(LUMA_WEIGHTS),
    DOWNSAMPLE_OUTER_REACH_TEXELS: wgslFloat(DOWNSAMPLE_OUTER_REACH_TEXELS),
    DOWNSAMPLE_INNER_REACH_TEXELS: wgslFloat(DOWNSAMPLE_INNER_REACH_TEXELS),
    DOWNSAMPLE_CENTRE_WEIGHT: wgslFloat(DOWNSAMPLE_CENTRE_WEIGHT),
    DOWNSAMPLE_CORNER_WEIGHT: wgslFloat(DOWNSAMPLE_CORNER_WEIGHT),
    BOX_AVERAGE: wgslFloat(BOX_AVERAGE),
    TENT_REACH_TEXELS: wgslFloat(TENT_REACH_TEXELS),
    TENT_CENTRE_WEIGHT: wgslFloat(TENT_CENTRE_WEIGHT),
    TENT_EDGE_WEIGHT: wgslFloat(TENT_EDGE_WEIGHT),
    TENT_CORNER_WEIGHT: wgslFloat(TENT_CORNER_WEIGHT),
    TENT_TOTAL_WEIGHT: wgslFloat(TENT_TOTAL_WEIGHT),
    SMALLEST_BLOOM_BRIGHTNESS: wgslFloat(SMALLEST_BLOOM_BRIGHTNESS),
    SOURCE_MIP_LEVEL: wgslFloat(SOURCE_MIP_LEVEL),
    KNEE_HALF: wgslFloat(KNEE_HALF),
    KNEE_DOUBLE: wgslFloat(KNEE_DOUBLE),
    ACES_TONE_MAPPING_ID: `${ACES_TONE_MAPPING_ID}u`,
    AGX_TONE_MAPPING_ID: `${AGX_TONE_MAPPING_ID}u`,
    REINHARD_TONE_MAPPING_ID: `${REINHARD_TONE_MAPPING_ID}u`,
    BLOOM_PREFILTER_OVERRIDE,
    TONE_MAPPING_OVERRIDE,
    ENCODE_SRGB_OUTPUT_OVERRIDE,
    COLOR_SPACE_WGSL,
    POST_PROCESS_BIND_GROUP: String(POST_PROCESS_BIND_GROUP),
    POST_SAMPLER_BINDING: String(POST_SAMPLER_BINDING),
    POST_SOURCE_BINDING: String(POST_SOURCE_BINDING),
    POST_UNIFORMS_BINDING: String(POST_UNIFORMS_BINDING),
    POST_BLOOM_BINDING: String(POST_BLOOM_BINDING),
    FULL_SCREEN_VERTEX_ENTRY_POINT,
    BLOOM_DOWNSAMPLE_ENTRY_POINT,
    BLOOM_UPSAMPLE_ENTRY_POINT,
    COMPOSITE_ENTRY_POINT,
});
