import {MAT4_FLOATS} from "../../../engine/math/mat4Layout";
import {GPU_SHADER_STAGE} from "../gpuTypes";
import {FLOAT_BYTES, VEC4_FLOATS} from "../gpuLightPacking";
import {MESH_POSITION_OFFSET, MESH_VERTEX_FLOATS} from "../gpuMeshPacking";
import {INSTANCE_FLOATS, INSTANCE_MATRIX_OFFSET} from "../gpuInstanceBatcher";
import {INSTANCE_MATRIX_COLUMNS, INSTANCE_MATRIX_FIRST_LOCATION, MODEL_PLACEHOLDER, POSITION_LOCATION} from "./basicLitShader";
import {SHADOW_CASTER_WGSL_TEMPLATE} from "./shadowCaster.wgsl.generated";
import {fillWgslPlaceholders, numberedLocationValues} from "./wgsl";

const UNIFORM_BUFFER_OFFSET_ALIGNMENT_BYTES = 256;

export const SHADOW_CASTER_SHADER_NAME = "shadow caster";
export const SHADOW_CASTER_VERTEX_ENTRY_POINT = "casterVertexMain";
export const SHADOW_CASTER_BIND_GROUP = 0;
export const SHADOW_CASTER_UNIFORMS_BINDING = 0;
export const SHADOW_CASTER_UNIFORM_BYTES = MAT4_FLOATS * FLOAT_BYTES;
export const SHADOW_CASTER_UNIFORM_STRIDE_BYTES = UNIFORM_BUFFER_OFFSET_ALIGNMENT_BYTES;

export const SHADOW_CASTER_BIND_GROUP_LAYOUT: GPUBindGroupLayoutDescriptor = {
    label: SHADOW_CASTER_SHADER_NAME,
    entries: [
        {binding: SHADOW_CASTER_UNIFORMS_BINDING, visibility: GPU_SHADER_STAGE.VERTEX, buffer: {type: "uniform", hasDynamicOffset: true, minBindingSize: SHADOW_CASTER_UNIFORM_BYTES}},
    ],
};

export const SHADOW_CASTER_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[] = [
    {
        arrayStride: MESH_VERTEX_FLOATS * FLOAT_BYTES,
        stepMode: "vertex",
        attributes: [
            {shaderLocation: POSITION_LOCATION, offset: MESH_POSITION_OFFSET * FLOAT_BYTES, format: "float32x3"},
        ],
    },
    {
        arrayStride: INSTANCE_FLOATS * FLOAT_BYTES,
        stepMode: "instance",
        attributes: Array.from({length: INSTANCE_MATRIX_COLUMNS}, (_, column): GPUVertexAttribute => ({
            shaderLocation: INSTANCE_MATRIX_FIRST_LOCATION + column,
            offset: (INSTANCE_MATRIX_OFFSET + column * VEC4_FLOATS) * FLOAT_BYTES,
            format: "float32x4",
        })),
    },
];

export const SHADOW_CASTER_WGSL = fillWgslPlaceholders(SHADOW_CASTER_WGSL_TEMPLATE, {
    SHADOW_CASTER_BIND_GROUP: String(SHADOW_CASTER_BIND_GROUP),
    SHADOW_CASTER_UNIFORMS_BINDING: String(SHADOW_CASTER_UNIFORMS_BINDING),
    POSITION_LOCATION: String(POSITION_LOCATION),
    ...numberedLocationValues(MODEL_PLACEHOLDER, INSTANCE_MATRIX_FIRST_LOCATION, INSTANCE_MATRIX_COLUMNS),
    SHADOW_CASTER_VERTEX_ENTRY_POINT,
});
