import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {PIXELS_UI_TOGGLE_PASSES} from "../pixels/pixelsUiTogglePasses";
import {TextSpriteFramebufferPassSystem} from "../pixels/textSpriteFramebufferPassSystem";
import {PIXELS_UI_LINES_PASSES, UiLinesPixelPassSystem} from "../pixels/uiLinesPixelPassSystem";
import {UiCheckboxSystem} from "../../engine/ui/checkbox/uiCheckboxSystem";
import {GPU_SPRITE_PASSES, GpuSpritePassSystem} from "./2d/gpuSpritePassSystem";
import {GPU_MESH_PASSES, GpuMeshPassSystem} from "./gpuMeshPassSystem";
import {GPU_WORLD_TEXT_PASSES} from "./gpuWorldTextPasses";
import {GPU_UI_PASSES, UiGpuPassSystem} from "./ui/uiGpuPassSystem";
import {GPU_UI_WORLD_VIEW_PASSES, UiWorldViewGpuPassSystem} from "./uiWorldViewGpuPassSystem";

export const GPU_PASS_LISTS: readonly (readonly RenderPassCtor[])[] = [
    GPU_MESH_PASSES,
    GPU_SPRITE_PASSES,
    GPU_WORLD_TEXT_PASSES,
    GPU_UI_PASSES,
    GPU_UI_WORLD_VIEW_PASSES,
    PIXELS_UI_LINES_PASSES,
    PIXELS_UI_TOGGLE_PASSES,
];

export const GPU_STANDARD_PASSES: readonly RenderPassCtor[] = [
    GpuMeshPassSystem,
    GpuSpritePassSystem,
    TextSpriteFramebufferPassSystem,
    UiGpuPassSystem,
    UiWorldViewGpuPassSystem,
    UiLinesPixelPassSystem,
    UiCheckboxSystem,
];
