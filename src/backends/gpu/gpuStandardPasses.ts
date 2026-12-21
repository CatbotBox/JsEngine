import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {PIXELS_UI_LINES_PASSES} from "../pixels/pixelsUiLinesPasses";
import {PIXELS_UI_TOGGLE_PASSES} from "../pixels/pixelsUiTogglePasses";
import {TextSpriteFramebufferPassSystem} from "../pixels/textSpriteFramebufferPassSystem";
import {UiLinesPixelPassSystem} from "../pixels/uiLinesPixelPassSystem";
import {UiCheckboxSystem} from "../../engine/ui/checkbox/uiCheckboxSystem";
import {GPU_SPRITE_PASSES} from "./2d/gpuSpritePasses";
import {GpuSpritePassSystem} from "./2d/gpuSpritePassSystem";
import {GPU_MESH_PASSES} from "./gpuMeshPasses";
import {GpuMeshPassSystem} from "./gpuMeshPassSystem";
import {GPU_UI_PASSES} from "./gpuUiPasses";
import {GPU_UI_WORLD_VIEW_PASSES} from "./gpuUiWorldViewPasses";
import {GPU_WORLD_TEXT_PASSES} from "./gpuWorldTextPasses";
import {UiGpuPassSystem} from "./ui/uiGpuPassSystem";
import {UiWorldViewGpuPassSystem} from "./uiWorldViewGpuPassSystem";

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
