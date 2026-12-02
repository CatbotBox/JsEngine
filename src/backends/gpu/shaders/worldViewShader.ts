import {GPU_SHADER_STAGE} from "../gpuTypes";
import type {GpuShader} from "../gpuTypes";

export const WORLD_VIEW_BIND_GROUP = 0;
export const WORLD_VIEW_TEXTURE_BINDING = 0;
export const WORLD_VIEW_RECT_BINDING = 1;
export const WORLD_VIEW_RECT_FLOATS = 8;
export const WORLD_VIEW_QUAD_VERTICES = 4;

export function worldViewBindGroupLayout(): GPUBindGroupLayoutDescriptor {
    return {
        label: WORLD_VIEW_NAME,
        entries: [
            {binding: WORLD_VIEW_TEXTURE_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "float"}},
            {binding: WORLD_VIEW_RECT_BINDING, visibility: GPU_SHADER_STAGE.VERTEX | GPU_SHADER_STAGE.FRAGMENT, buffer: {type: "uniform"}},
        ],
    };
}

export const WORLD_VIEW_NAME = "world view";

function worldViewWgsl(): string {
    return `
struct WorldViewRect {
    origin: vec2f,
    size: vec2f,
    canvas: vec2f,
}

@group(${WORLD_VIEW_BIND_GROUP}) @binding(${WORLD_VIEW_TEXTURE_BINDING}) var frameTexture: texture_2d<f32>;
@group(${WORLD_VIEW_BIND_GROUP}) @binding(${WORLD_VIEW_RECT_BINDING}) var<uniform> rect: WorldViewRect;

@vertex
fn vertexMain(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
    let corner = vec2f(f32(index & 1u), f32(index >> 1u));
    let px = rect.origin + corner * rect.size;
    return vec4f(px.x / rect.canvas.x * 2.0 - 1.0, 1.0 - px.y / rect.canvas.y * 2.0, 0.0, 1.0);
}

@fragment
fn fragmentMain(@builtin(position) position: vec4f) -> @location(0) vec4f {
    let texels = textureDimensions(frameTexture);
    let texel = vec2u(max((position.xy - rect.origin) * vec2f(texels) / rect.size, vec2f(0.0)));
    return vec4f(textureLoad(frameTexture, min(texel, texels - vec2u(1u)), 0).rgb, 1.0);
}
`;
}

export function worldViewShader(): GpuShader {
    return {name: WORLD_VIEW_NAME, code: worldViewWgsl(), vertexEntryPoint: "vertexMain", fragmentEntryPoint: "fragmentMain"};
}
