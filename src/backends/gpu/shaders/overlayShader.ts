import {GPU_SHADER_STAGE} from "../gpuTypes";
import type {GpuShader} from "../gpuTypes";
import {OVERLAY_WGSL_TEMPLATE} from "./overlay.wgsl.generated";
import {fillWgslPlaceholders} from "./wgsl";

export const OVERLAY_BIND_GROUP = 0;
export const OVERLAY_SAMPLER_BINDING = 0;
export const OVERLAY_TEXTURE_BINDING = 1;
export const FULL_SCREEN_TRIANGLE_VERTICES = 3;

export const OVERLAY_BIND_GROUP_LAYOUT: GPUBindGroupLayoutDescriptor = {
    label: "overlay",
    entries: [
        {binding: OVERLAY_SAMPLER_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, sampler: {type: "filtering"}},
        {binding: OVERLAY_TEXTURE_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "float"}},
    ],
};

const OVERLAY_WGSL = fillWgslPlaceholders(OVERLAY_WGSL_TEMPLATE, {
    OVERLAY_BIND_GROUP: String(OVERLAY_BIND_GROUP),
    OVERLAY_SAMPLER_BINDING: String(OVERLAY_SAMPLER_BINDING),
    OVERLAY_TEXTURE_BINDING: String(OVERLAY_TEXTURE_BINDING),
});

export const OVERLAY: GpuShader = {
    name: "overlay",
    code: OVERLAY_WGSL,
    vertexEntryPoint: "vertexMain",
    fragmentEntryPoint: "fragmentMain",
};
