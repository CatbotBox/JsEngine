import {
    LIGHT_KIND_DIRECTIONAL,
    LIGHT_KIND_RECT,
    LIGHT_KIND_SPHERE,
    LIGHT_KIND_SPOT,
    LIGHT_KIND_TUBE,
} from "../../../engine/rendering/3d/lighting/sceneLights";
import {
    AREA_LIGHT_WIDENING_DIVISOR,
    ROUGHNESS_FROM_SHININESS,
    SMALLEST_LIGHT_DISTANCE,
    SMALLEST_RAY_PLANE_COSINE,
    SMALLEST_ROUGHNESS,
    SMALLEST_SEGMENT_RAY_SPREAD,
} from "../../../engine/rendering/3d/lighting/shapedLightMath";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {GPU_SHADER_STAGE} from "../gpuTypes";
import type {GpuShader} from "../gpuTypes";
import {FLOAT_BYTES, LIGHTS_UNLIT, NO_SHADOW_MAP_SLOT, VEC4_FLOATS} from "../gpuLightPacking";
import {MESH_NORMAL_OFFSET, MESH_POSITION_OFFSET, MESH_UV_OFFSET, MESH_VERTEX_FLOATS} from "../gpuMeshPacking";
import {INSTANCE_FLOATS, INSTANCE_MATRIX_OFFSET, INSTANCE_PARAMS_OFFSET, INSTANCE_TINT_OFFSET} from "../gpuInstanceBatcher";
import {LIT_SURFACE_SHADER, SURFACE_SHADER_PARAMS} from "../gpuSurfaceShader";
import {
    FULLY_LIT,
    NO_SHADOWED_LIGHT,
    SHADOW_MAP_FARTHEST_DEPTH,
    SHADOW_PROJECTION_CUBE,
    SHADOW_PROJECTION_PERSPECTIVE,
} from "../gpuShadowPacking";
import {LARGEST_HDR_SCENE_VALUE} from "../gpuSceneOutput";
import {COLOR_SPACE_WGSL} from "./colorSpaceShader";
import {LIT_SURFACE_WGSL_TEMPLATE} from "./litSurface.wgsl.generated";
import {SURFACE_PRELUDE_WGSL_TEMPLATE} from "./surfacePrelude.wgsl.generated";
import {fillWgslPlaceholders, numberedLocationValues, wgslFloat} from "./wgsl";

export const FRAME_BIND_GROUP = 0;
export const MATERIAL_BIND_GROUP = 1;
export const FRAME_UNIFORMS_BINDING = 0;
export const LIGHTS_BINDING = 1;
export const SHADOWS_BINDING = 2;
export const DIRECTIONAL_SHADOW_MAPS_BINDING = 3;
export const SHADOW_SAMPLER_BINDING = 4;
export const SPOT_SHADOW_MAPS_BINDING = 5;
export const POINT_SHADOW_MAPS_BINDING = 6;
export const MATERIAL_UNIFORMS_BINDING = 0;
export const MATERIAL_SAMPLER_BINDING = 1;
export const MATERIAL_TEXTURE_BINDING = 2;
export const MATERIAL_SPECULAR_TEXTURE_BINDING = 3;

export const MESH_VERTEX_BUFFER_SLOT = 0;
export const INSTANCE_VERTEX_BUFFER_SLOT = 1;
export const POSITION_LOCATION = 0;
export const NORMAL_LOCATION = 1;
export const UV_LOCATION = 2;
export const INSTANCE_MATRIX_FIRST_LOCATION = 3;
export const INSTANCE_MATRIX_COLUMNS = 4;
export const INSTANCE_TINT_LOCATION = INSTANCE_MATRIX_FIRST_LOCATION + INSTANCE_MATRIX_COLUMNS;
export const INSTANCE_PARAMS_FIRST_LOCATION = INSTANCE_TINT_LOCATION + 1;
export const INSTANCE_PARAMS_VECTORS = SURFACE_SHADER_PARAMS / VEC4_FLOATS;

export const MATERIAL_DIFFUSE_OFFSET = 0;
export const MATERIAL_EMISSIVE_OFFSET = MATERIAL_DIFFUSE_OFFSET + VEC4_FLOATS;
export const MATERIAL_SPECULAR_OFFSET = MATERIAL_EMISSIVE_OFFSET + VEC4_FLOATS;
export const MATERIAL_SHININESS_OFFSET = MATERIAL_SPECULAR_OFFSET + 3;
export const MATERIAL_TEXTURED_OFFSET = MATERIAL_SPECULAR_OFFSET + VEC4_FLOATS;
export const MATERIAL_SPECULAR_CUTOFF_OFFSET = MATERIAL_TEXTURED_OFFSET + 1;
export const MATERIAL_UNIFORM_FLOATS = MATERIAL_TEXTURED_OFFSET + VEC4_FLOATS;
export const MATERIAL_TEXTURED = 1;
export const MATERIAL_UNTEXTURED = 0;

export const ALPHA_TEST_THRESHOLD = 128 / CHANNEL_MAX;
export const HIGHEST_NORMAL_DOT_HALF = 1;
export const SMALLEST_HIGHLIGHT_BASE = 1e-30;
export const SPECULAR_TEXTURE_MIP_LEVEL = 0;
const SINGULAR_NORMAL_MATRIX_EPSILON = 1e-12;

export const SHADOW_PCF_REACH_TAPS = 1;
const SIDES_PER_AXIS = 2;
const CENTRE_TAP = 1;
const AXES_PER_MAP = 2;
export const SHADOW_PCF_TAPS = (SHADOW_PCF_REACH_TAPS * SIDES_PER_AXIS + CENTRE_TAP) ** AXES_PER_MAP;
export const NDC_TO_UV_SCALE = 0.5;

export const SURFACE_VERTEX_ENTRY_POINT = "vertexMain";
export const SURFACE_FRAGMENT_ENTRY_POINT = "fragmentMain";
export const SURFACE_FUNCTION_SIGNATURE = "fn surface(input: SurfaceInput) -> vec4f";
export const HDR_SCENE_OUTPUT_OVERRIDE = "HDR_SCENE_OUTPUT";
export const MODEL_PLACEHOLDER = "MODEL";
const PARAMS_PLACEHOLDER = "PARAMS";

export const FRAME_BIND_GROUP_LAYOUT: GPUBindGroupLayoutDescriptor = {
    label: "frame",
    entries: [
        {binding: FRAME_UNIFORMS_BINDING, visibility: GPU_SHADER_STAGE.VERTEX | GPU_SHADER_STAGE.FRAGMENT, buffer: {type: "uniform"}},
        {binding: LIGHTS_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, buffer: {type: "read-only-storage"}},
        {binding: SHADOWS_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, buffer: {type: "read-only-storage"}},
        {binding: DIRECTIONAL_SHADOW_MAPS_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "depth", viewDimension: "2d-array"}},
        {binding: SHADOW_SAMPLER_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, sampler: {type: "comparison"}},
        {binding: SPOT_SHADOW_MAPS_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "depth", viewDimension: "2d-array"}},
        {binding: POINT_SHADOW_MAPS_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "depth", viewDimension: "cube-array"}},
    ],
};

export const MATERIAL_BIND_GROUP_LAYOUT: GPUBindGroupLayoutDescriptor = {
    label: "material",
    entries: [
        {binding: MATERIAL_UNIFORMS_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, buffer: {type: "uniform"}},
        {binding: MATERIAL_SAMPLER_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, sampler: {type: "filtering"}},
        {binding: MATERIAL_TEXTURE_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "float"}},
        {binding: MATERIAL_SPECULAR_TEXTURE_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "float"}},
    ],
};

function instanceVector(shaderLocation: number, floatOffset: number): GPUVertexAttribute {
    return {shaderLocation, offset: floatOffset * FLOAT_BYTES, format: "float32x4"};
}

export const BASIC_LIT_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[] = [
    {
        arrayStride: MESH_VERTEX_FLOATS * FLOAT_BYTES,
        stepMode: "vertex",
        attributes: [
            {shaderLocation: POSITION_LOCATION, offset: MESH_POSITION_OFFSET * FLOAT_BYTES, format: "float32x3"},
            {shaderLocation: NORMAL_LOCATION, offset: MESH_NORMAL_OFFSET * FLOAT_BYTES, format: "float32x3"},
            {shaderLocation: UV_LOCATION, offset: MESH_UV_OFFSET * FLOAT_BYTES, format: "float32x2"},
        ],
    },
    {
        arrayStride: INSTANCE_FLOATS * FLOAT_BYTES,
        stepMode: "instance",
        attributes: [
            ...Array.from({length: INSTANCE_MATRIX_COLUMNS}, (_, column) =>
                instanceVector(INSTANCE_MATRIX_FIRST_LOCATION + column, INSTANCE_MATRIX_OFFSET + column * VEC4_FLOATS)),
            instanceVector(INSTANCE_TINT_LOCATION, INSTANCE_TINT_OFFSET),
            ...Array.from({length: INSTANCE_PARAMS_VECTORS}, (_, vector) =>
                instanceVector(INSTANCE_PARAMS_FIRST_LOCATION + vector, INSTANCE_PARAMS_OFFSET + vector * VEC4_FLOATS)),
        ],
    },
];

const SURFACE_PRELUDE_WGSL = fillWgslPlaceholders(SURFACE_PRELUDE_WGSL_TEMPLATE, {
    LIGHT_KIND_DIRECTIONAL: wgslFloat(LIGHT_KIND_DIRECTIONAL),
    LIGHT_KIND_SPOT: wgslFloat(LIGHT_KIND_SPOT),
    LIGHT_KIND_SPHERE: wgslFloat(LIGHT_KIND_SPHERE),
    LIGHT_KIND_TUBE: wgslFloat(LIGHT_KIND_TUBE),
    LIGHT_KIND_RECT: wgslFloat(LIGHT_KIND_RECT),
    AREA_LIGHT_WIDENING_DIVISOR: wgslFloat(AREA_LIGHT_WIDENING_DIVISOR),
    ROUGHNESS_FROM_SHININESS: wgslFloat(ROUGHNESS_FROM_SHININESS),
    SMALLEST_ROUGHNESS: wgslFloat(SMALLEST_ROUGHNESS),
    SMALLEST_LIGHT_DISTANCE: wgslFloat(SMALLEST_LIGHT_DISTANCE),
    SMALLEST_SEGMENT_RAY_SPREAD: wgslFloat(SMALLEST_SEGMENT_RAY_SPREAD),
    SMALLEST_RAY_PLANE_COSINE: wgslFloat(SMALLEST_RAY_PLANE_COSINE),
    ALPHA_TEST_THRESHOLD: wgslFloat(ALPHA_TEST_THRESHOLD),
    SINGULAR_NORMAL_MATRIX_EPSILON: wgslFloat(SINGULAR_NORMAL_MATRIX_EPSILON),
    MATERIAL_UNTEXTURED: wgslFloat(MATERIAL_UNTEXTURED),
    HIGHEST_NORMAL_DOT_HALF: wgslFloat(HIGHEST_NORMAL_DOT_HALF),
    SMALLEST_HIGHLIGHT_BASE: wgslFloat(SMALLEST_HIGHLIGHT_BASE),
    SPECULAR_TEXTURE_MIP_LEVEL: wgslFloat(SPECULAR_TEXTURE_MIP_LEVEL),
    LIGHTS_UNLIT: `${LIGHTS_UNLIT}u`,
    SURFACE_SHADER_PARAMS: `${SURFACE_SHADER_PARAMS}u`,
    NO_SHADOWED_LIGHT: `${NO_SHADOWED_LIGHT}u`,
    NO_SHADOW_MAP_SLOT: wgslFloat(NO_SHADOW_MAP_SLOT),
    SHADOW_PROJECTION_PERSPECTIVE: `${SHADOW_PROJECTION_PERSPECTIVE}u`,
    SHADOW_PROJECTION_CUBE: `${SHADOW_PROJECTION_CUBE}u`,
    FULLY_LIT: wgslFloat(FULLY_LIT),
    SHADOW_MAP_FARTHEST_DEPTH: wgslFloat(SHADOW_MAP_FARTHEST_DEPTH),
    SHADOW_PCF_REACH_TAPS: String(SHADOW_PCF_REACH_TAPS),
    SHADOW_PCF_TAPS: wgslFloat(SHADOW_PCF_TAPS),
    NDC_TO_UV_SCALE: wgslFloat(NDC_TO_UV_SCALE),
    NEGATED_NDC_TO_UV_SCALE: wgslFloat(-NDC_TO_UV_SCALE),
    LARGEST_HDR_SCENE_VALUE: wgslFloat(LARGEST_HDR_SCENE_VALUE),
    HDR_SCENE_OUTPUT_OVERRIDE,
    COLOR_SPACE_WGSL,
    FRAME_BIND_GROUP: String(FRAME_BIND_GROUP),
    FRAME_UNIFORMS_BINDING: String(FRAME_UNIFORMS_BINDING),
    LIGHTS_BINDING: String(LIGHTS_BINDING),
    SHADOWS_BINDING: String(SHADOWS_BINDING),
    DIRECTIONAL_SHADOW_MAPS_BINDING: String(DIRECTIONAL_SHADOW_MAPS_BINDING),
    SHADOW_SAMPLER_BINDING: String(SHADOW_SAMPLER_BINDING),
    SPOT_SHADOW_MAPS_BINDING: String(SPOT_SHADOW_MAPS_BINDING),
    POINT_SHADOW_MAPS_BINDING: String(POINT_SHADOW_MAPS_BINDING),
    MATERIAL_BIND_GROUP: String(MATERIAL_BIND_GROUP),
    MATERIAL_UNIFORMS_BINDING: String(MATERIAL_UNIFORMS_BINDING),
    MATERIAL_SAMPLER_BINDING: String(MATERIAL_SAMPLER_BINDING),
    MATERIAL_TEXTURE_BINDING: String(MATERIAL_TEXTURE_BINDING),
    MATERIAL_SPECULAR_TEXTURE_BINDING: String(MATERIAL_SPECULAR_TEXTURE_BINDING),
    POSITION_LOCATION: String(POSITION_LOCATION),
    NORMAL_LOCATION: String(NORMAL_LOCATION),
    UV_LOCATION: String(UV_LOCATION),
    ...numberedLocationValues(MODEL_PLACEHOLDER, INSTANCE_MATRIX_FIRST_LOCATION, INSTANCE_MATRIX_COLUMNS),
    INSTANCE_TINT_LOCATION: String(INSTANCE_TINT_LOCATION),
    ...numberedLocationValues(PARAMS_PLACEHOLDER, INSTANCE_PARAMS_FIRST_LOCATION, INSTANCE_PARAMS_VECTORS),
    SURFACE_VERTEX_ENTRY_POINT,
    SURFACE_FRAGMENT_ENTRY_POINT,
});

export const LIT_SURFACE_WGSL = fillWgslPlaceholders(LIT_SURFACE_WGSL_TEMPLATE, {SURFACE_FUNCTION_SIGNATURE});

export function assembleSurfaceShader(name: string, surfaceSource: string): GpuShader {
    return {
        name,
        code: SURFACE_PRELUDE_WGSL + surfaceSource,
        vertexEntryPoint: SURFACE_VERTEX_ENTRY_POINT,
        fragmentEntryPoint: SURFACE_FRAGMENT_ENTRY_POINT,
    };
}

export const BASIC_LIT: GpuShader = assembleSurfaceShader(LIT_SURFACE_SHADER, LIT_SURFACE_WGSL);
