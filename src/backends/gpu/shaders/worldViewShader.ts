import {GPU_SHADER_STAGE} from "../gpuTypes";
import type {GpuShader} from "../gpuTypes";
import {fillWgslPlaceholders} from "./wgsl";
import {WORLD_VIEW_WGSL_TEMPLATE} from "./worldView.wgsl.generated";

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
    return fillWgslPlaceholders(WORLD_VIEW_WGSL_TEMPLATE, {
        WORLD_VIEW_BIND_GROUP: String(WORLD_VIEW_BIND_GROUP),
        WORLD_VIEW_TEXTURE_BINDING: String(WORLD_VIEW_TEXTURE_BINDING),
        WORLD_VIEW_RECT_BINDING: String(WORLD_VIEW_RECT_BINDING),
    });
}

export function worldViewShader(): GpuShader {
    return {name: WORLD_VIEW_NAME, code: worldViewWgsl(), vertexEntryPoint: "vertexMain", fragmentEntryPoint: "fragmentMain"};
}
