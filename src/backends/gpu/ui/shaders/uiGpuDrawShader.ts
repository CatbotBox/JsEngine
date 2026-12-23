import {HALF} from "../../../../engine/math/units";
import {CHANNEL_MAX} from "../../../../engine/rendering/packedRgb";
import {GPU_SHADER_STAGE} from "../../gpuTypes";
import type {GpuShader} from "../../gpuTypes";
import {fillWgslPlaceholders, wgslFloat} from "../../shaders/wgsl";
import {
    UI_GPU_EDGE_BOTTOM,
    UI_GPU_EDGE_LEFT,
    UI_GPU_EDGE_RIGHT,
    UI_GPU_EDGE_TOP,
    UI_GPU_FILL,
    UI_GPU_GLYPH,
    UI_GPU_IMAGE,
    UI_GPU_KIND_BITS,
    UI_GPU_KIND_MASK,
    UI_GPU_LINE,
    UI_GPU_ROUNDED_FILL,
    UI_GPU_WORLD_VIEW,
} from "../uiGpuInstances";
import {UI_GPU_DRAW_WGSL_TEMPLATE} from "./uiGpuDraw.wgsl.generated";

export const UI_GPU_DRAW_NAME = "ui draw";
export const UI_GPU_TEXTURE_NAME = "ui texture";
export const UI_GPU_BIND_GROUP = 0;
export const UI_GPU_FRAME_BINDING = 0;
export const UI_GPU_INSTANCES_BINDING = 1;
export const UI_GPU_GLYPH_ATLAS_BINDING = 2;
export const UI_GPU_TEXTURE_BIND_GROUP = 1;
export const UI_GPU_IMAGE_TEXTURE_BINDING = 0;
export const UI_GPU_FRAME_FLOATS = 4;
export const UI_GPU_FRAMEBUFFER_WIDTH_OFFSET = 0;
export const UI_GPU_FRAMEBUFFER_HEIGHT_OFFSET = 1;
export const UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_X_OFFSET = 2;
export const UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_Y_OFFSET = 3;
export const UI_GPU_QUAD_VERTICES = 4;
export const UI_GPU_HALF_PIXEL = HALF;
export const UI_GPU_HALF_WORD_BITS = 16;
export const UI_GPU_HALF_WORD_MASK = (1 << UI_GPU_HALF_WORD_BITS) - 1;
const UI_GPU_MAX_SAMPLES_PER_AXIS = 8;

export const UI_GPU_ALPHA_BLENDING: GPUBlendState = {
    color: {srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha", operation: "add"},
    alpha: {srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add"},
};

export function uiGpuBindGroupLayout(): GPUBindGroupLayoutDescriptor {
    return {
        label: UI_GPU_DRAW_NAME,
        entries: [
            {binding: UI_GPU_FRAME_BINDING, visibility: GPU_SHADER_STAGE.VERTEX | GPU_SHADER_STAGE.FRAGMENT, buffer: {type: "uniform"}},
            {binding: UI_GPU_INSTANCES_BINDING, visibility: GPU_SHADER_STAGE.VERTEX, buffer: {type: "read-only-storage"}},
            {binding: UI_GPU_GLYPH_ATLAS_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "float", viewDimension: "2d"}},
        ],
    };
}

export function uiGpuTextureBindGroupLayout(): GPUBindGroupLayoutDescriptor {
    return {
        label: UI_GPU_TEXTURE_NAME,
        entries: [{binding: UI_GPU_IMAGE_TEXTURE_BINDING, visibility: GPU_SHADER_STAGE.FRAGMENT, texture: {sampleType: "float", viewDimension: "2d"}}],
    };
}

function uiGpuDrawWgsl(): string {
    return fillWgslPlaceholders(UI_GPU_DRAW_WGSL_TEMPLATE, {
        UI_GPU_BIND_GROUP: String(UI_GPU_BIND_GROUP),
        UI_GPU_FRAME_BINDING: String(UI_GPU_FRAME_BINDING),
        UI_GPU_INSTANCES_BINDING: String(UI_GPU_INSTANCES_BINDING),
        UI_GPU_GLYPH_ATLAS_BINDING: String(UI_GPU_GLYPH_ATLAS_BINDING),
        UI_GPU_TEXTURE_BIND_GROUP: String(UI_GPU_TEXTURE_BIND_GROUP),
        UI_GPU_IMAGE_TEXTURE_BINDING: String(UI_GPU_IMAGE_TEXTURE_BINDING),
        UI_GPU_FILL: String(UI_GPU_FILL),
        UI_GPU_ROUNDED_FILL: String(UI_GPU_ROUNDED_FILL),
        UI_GPU_GLYPH: String(UI_GPU_GLYPH),
        UI_GPU_IMAGE: String(UI_GPU_IMAGE),
        UI_GPU_LINE: String(UI_GPU_LINE),
        UI_GPU_WORLD_VIEW: String(UI_GPU_WORLD_VIEW),
        UI_GPU_KIND_BITS: String(UI_GPU_KIND_BITS),
        UI_GPU_KIND_MASK: String(UI_GPU_KIND_MASK),
        UI_GPU_EDGE_LEFT: String(UI_GPU_EDGE_LEFT),
        UI_GPU_EDGE_TOP: String(UI_GPU_EDGE_TOP),
        UI_GPU_EDGE_RIGHT: String(UI_GPU_EDGE_RIGHT),
        UI_GPU_EDGE_BOTTOM: String(UI_GPU_EDGE_BOTTOM),
        HALF: wgslFloat(HALF),
        HALF_PIXEL: wgslFloat(UI_GPU_HALF_PIXEL),
        HALF_WORD_BITS: String(UI_GPU_HALF_WORD_BITS),
        HALF_WORD_MASK: String(UI_GPU_HALF_WORD_MASK),
        CHANNEL_MAX: wgslFloat(CHANNEL_MAX),
        MAX_SAMPLES_PER_AXIS: String(UI_GPU_MAX_SAMPLES_PER_AXIS),
    });
}

export function uiGpuDrawShader(): GpuShader {
    return {name: UI_GPU_DRAW_NAME, code: uiGpuDrawWgsl(), vertexEntryPoint: "vertexMain", fragmentEntryPoint: "fragmentMain"};
}
