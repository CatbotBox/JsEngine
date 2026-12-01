import {GPU_SHADER_STAGE} from "../../gpuTypes";
import type {GpuShader} from "../../gpuTypes";
import {FLOAT_BYTES} from "../../gpuLightPacking";
import {wgslFloat} from "../../shaders/wgsl";
import {SPRITE_ATLAS_OFFSET, SPRITE_COLOR_OFFSET, SPRITE_DEPTH_OFFSET, SPRITE_INSTANCE_FLOATS, SPRITE_RECT_OFFSET} from "../gpuSpriteInstances";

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

export const SPRITE_WGSL = `
const DEPTH_EXTENT: f32 = ${wgslFloat(SPRITE_DEPTH_EXTENT)};

struct SpriteFrame {
    framebufferSize: vec2f,
    renderScale: vec2f,
}

@group(${SPRITE_FRAME_BIND_GROUP}) @binding(${SPRITE_FRAME_UNIFORMS_BINDING}) var<uniform> spriteFrame: SpriteFrame;
@group(${SPRITE_PAGE_BIND_GROUP}) @binding(${SPRITE_PAGE_TEXTURE_BINDING}) var atlasPage: texture_2d<f32>;

struct SpriteInstance {
    @location(${SPRITE_RECT_LOCATION}) rect: vec4f,
    @location(${SPRITE_ATLAS_LOCATION}) atlas: vec4u,
    @location(${SPRITE_COLOR_LOCATION}) color: vec4f,
    @location(${SPRITE_DEPTH_LOCATION}) depth: f32,
}

struct SpriteVertex {
    @builtin(position) clip: vec4f,
    @location(0) @interpolate(flat) rect: vec4f,
    @location(1) @interpolate(flat) atlas: vec4u,
    @location(2) @interpolate(flat) color: vec4f,
}

@vertex
fn vertexMain(@builtin(vertex_index) index: u32, instance: SpriteInstance) -> SpriteVertex {
    var corners = array<vec2f, ${SPRITE_QUAD_VERTICES}>(
        vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
        vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0),
    );
    let framebufferPx = instance.rect.xy + corners[index] * instance.rect.zw;
    let ndc = framebufferPx / spriteFrame.framebufferSize * 2.0 - 1.0;
    let depth = (clamp(instance.depth, -DEPTH_EXTENT, DEPTH_EXTENT) + DEPTH_EXTENT) / (2.0 * DEPTH_EXTENT);
    var output: SpriteVertex;
    output.clip = vec4f(ndc.x, -ndc.y, depth, 1.0);
    output.rect = instance.rect;
    output.atlas = instance.atlas;
    output.color = instance.color;
    return output;
}

@fragment
fn fragmentMain(input: SpriteVertex) -> @location(0) vec4f {
    let framebufferPx = vec2i(floor(input.clip.xy / spriteFrame.renderScale));
    let rectSize = vec2i(input.rect.zw);
    let local = framebufferPx - vec2i(input.rect.xy);
    if (any(local < vec2i(0)) || any(local >= rectSize)) {
        discard;
    }
    let texel = vec2u(local) * input.atlas.zw / vec2u(rectSize);
    let sampled = textureLoad(atlasPage, input.atlas.xy + texel, 0);
    let alpha = sampled.a * input.color.a;
    if (alpha <= 0.0) {
        discard;
    }
    return vec4f(sampled.rgb * input.color.rgb, alpha);
}
`;

export const SPRITE: GpuShader = {
    name: "sprite",
    code: SPRITE_WGSL,
    vertexEntryPoint: "vertexMain",
    fragmentEntryPoint: "fragmentMain",
};
