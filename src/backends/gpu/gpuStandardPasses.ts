import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {PIXELS_SPRITE_PASSES} from "../pixels/2d/pixelsSpritePasses";
import {SpritePixelPassSystem} from "../pixels/2d/spritePixelPassSystem";
import {PIXELS_UI_PASSES} from "../pixels/pixelsUiPasses";
import {PIXELS_WORLD_TEXT_PASSES} from "../pixels/pixelsWorldTextPasses";
import {TextSpritePixelPassSystem} from "../pixels/textSpritePixelPassSystem";
import {UiPixelPassSystem} from "../pixels/uiPixelPassSystem";
import {GPU_MESH_PASSES} from "./gpuMeshPasses";
import {GpuMeshPassSystem} from "./gpuMeshPassSystem";
import {GPU_UI_WORLD_VIEW_PASSES} from "./gpuUiWorldViewPasses";
import {UiWorldViewGpuPassSystem} from "./uiWorldViewGpuPassSystem";

export const GPU_PASS_LISTS: readonly (readonly RenderPassCtor[])[] = [
    GPU_MESH_PASSES,
    PIXELS_SPRITE_PASSES,
    PIXELS_WORLD_TEXT_PASSES,
    PIXELS_UI_PASSES,
    GPU_UI_WORLD_VIEW_PASSES,
];

export const GPU_STANDARD_PASSES: readonly RenderPassCtor[] = [
    GpuMeshPassSystem,
    SpritePixelPassSystem,
    TextSpritePixelPassSystem,
    UiPixelPassSystem,
    UiWorldViewGpuPassSystem,
];
