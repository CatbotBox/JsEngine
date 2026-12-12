import {GPU_SHADER_STAGE} from "../../gpuTypes";
import type {GpuShader} from "../../gpuTypes";
import {FLOAT_BYTES} from "../../gpuLightPacking";
import {fillWgslPlaceholders} from "../../shaders/wgsl";
import {SPRITE_ATLAS_OFFSET, SPRITE_COLOR_OFFSET, SPRITE_DEPTH_OFFSET, SPRITE_INSTANCE_FLOATS, SPRITE_RECT_OFFSET} from "../gpuSpriteInstances";
import {SPRITE_WGSL_TEMPLATE} from "./sprite.wgsl.generated";

export const SPRITE_FRAME_BIND_GROUP = 0;
export const SPRITE_PAGE_BIND_GROUP = 1;
export const SPRITE_FRAME_UNIFORMS_BINDING = 0;
export const SPRITE_PAGE_TEXTURE_BINDING = 0;
export const SPRITE_INSTANCE_VERTEX_BUFFER_SLOT = 0;
export const SPRITE_RECT_LOCATION = 0;
export const SPRITE_ATLAS_LOCATION = 1;
export const SPRITE_COLOR_LOCATION = 2;
export const SPRITE_DEPTH_LOCATION = 3;
export const SPRITE_QUAD_VERTICES = 6;
export const SPRITE_DEPTH_EXTENT = 1000;
export const SPRITE_FRAME_SIZE_OFFSET = 0;
export const SPRITE_FRAME_RENDER_SCALE_OFFSET = 2;
export const SPRITE_FRAME_UNIFORM_FLOATS = 4;

export const SPRITE_FRAME_BIND_GROUP_LAYOUT: GPUBindGroupLayoutDescriptor = {
    label: "sprite frame",
    entries: [
        {binding: SPRITE_FRAME_UNIFORMS_BINDING, visibility: GPU_SHADER_STAGE.VERTEX | GPU_SHADER_STAGE.FRAGMENT, buffer: {type: "uniform"}},
    ],
};

export const SPRITE_PAGE_BIND_GROUP_LAYOUT: GPUBindGroupLayoutDescriptor = {
    label: "sprite atlas page",
    entries: [
        {binding: SPRITE_PAGE_TEXTURE_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "float"}},
    ],
};

export const SPRITE_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[] = [{
    arrayStride: SPRITE_INSTANCE_FLOATS * FLOAT_BYTES,
    stepMode: "instance",
    attributes: [
        {shaderLocation: SPRITE_RECT_LOCATION, offset: SPRITE_RECT_OFFSET * FLOAT_BYTES, format: "float32x4"},
        {shaderLocation: SPRITE_ATLAS_LOCATION, offset: SPRITE_ATLAS_OFFSET * FLOAT_BYTES, format: "uint32x4"},
        {shaderLocation: SPRITE_COLOR_LOCATION, offset: SPRITE_COLOR_OFFSET * FLOAT_BYTES, format: "float32x4"},
        {shaderLocation: SPRITE_DEPTH_LOCATION, offset: SPRITE_DEPTH_OFFSET * FLOAT_BYTES, format: "float32"},
    ],
}];

export const SPRITE_WGSL = fillWgslPlaceholders(SPRITE_WGSL_TEMPLATE, {
    SPRITE_DEPTH_EXTENT: String(SPRITE_DEPTH_EXTENT),
    SPRITE_FRAME_BIND_GROUP: String(SPRITE_FRAME_BIND_GROUP),
    SPRITE_FRAME_UNIFORMS_BINDING: String(SPRITE_FRAME_UNIFORMS_BINDING),
    SPRITE_PAGE_BIND_GROUP: String(SPRITE_PAGE_BIND_GROUP),
    SPRITE_PAGE_TEXTURE_BINDING: String(SPRITE_PAGE_TEXTURE_BINDING),
    SPRITE_RECT_LOCATION: String(SPRITE_RECT_LOCATION),
    SPRITE_ATLAS_LOCATION: String(SPRITE_ATLAS_LOCATION),
    SPRITE_COLOR_LOCATION: String(SPRITE_COLOR_LOCATION),
    SPRITE_DEPTH_LOCATION: String(SPRITE_DEPTH_LOCATION),
    SPRITE_QUAD_VERTICES: String(SPRITE_QUAD_VERTICES),
});

export const SPRITE: GpuShader = {
    name: "sprite",
    code: SPRITE_WGSL,
    vertexEntryPoint: "vertexMain",
    fragmentEntryPoint: "fragmentMain",
};
