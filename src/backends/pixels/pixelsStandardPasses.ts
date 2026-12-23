import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {PIXELS_SPRITE_PASSES, SpritePixelPassSystem} from "./2d/spritePixelPassSystem";
import {MeshPixelPassSystem, PIXELS_MESH_PASSES} from "./3d/meshPixelPassSystem";
import {PIXELS_UI_TOGGLE_PASSES} from "./pixelsUiTogglePasses";
import {PIXELS_WORLD_TEXT_PASSES, TextSpritePixelPassSystem} from "./textSpritePixelPassSystem";
import {UiCheckboxSystem} from "../../engine/ui/checkbox/uiCheckboxSystem";
import {PIXELS_UI_LINES_PASSES, UiLinesPixelPassSystem} from "./uiLinesPixelPassSystem";
import {PIXELS_UI_PASSES, UiPixelPassSystem} from "./uiPixelPassSystem";
import {PIXELS_UI_WORLD_VIEW_PASSES, UiWorldViewPixelPassSystem} from "./uiWorldViewPixelPassSystem";

export const PIXELS_PASS_LISTS: readonly (readonly RenderPassCtor[])[] = [
    PIXELS_MESH_PASSES,
    PIXELS_SPRITE_PASSES,
    PIXELS_WORLD_TEXT_PASSES,
    PIXELS_UI_PASSES,
    PIXELS_UI_WORLD_VIEW_PASSES,
    PIXELS_UI_LINES_PASSES,
    PIXELS_UI_TOGGLE_PASSES,
];

export const PIXELS_PASSES_WITHOUT_MESHES: readonly RenderPassCtor[] = [
    SpritePixelPassSystem,
    TextSpritePixelPassSystem,
    UiPixelPassSystem,
    UiWorldViewPixelPassSystem,
    UiLinesPixelPassSystem,
    UiCheckboxSystem,
];

export const PIXELS_STANDARD_PASSES: readonly RenderPassCtor[] = [
    MeshPixelPassSystem,
    SpritePixelPassSystem,
    TextSpritePixelPassSystem,
    UiPixelPassSystem,
    UiWorldViewPixelPassSystem,
    UiLinesPixelPassSystem,
    UiCheckboxSystem,
];
